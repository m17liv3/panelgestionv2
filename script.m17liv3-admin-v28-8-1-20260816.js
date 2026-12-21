// google-authenticator-mfa-v1.3.1-7-links-fijos-fix
var CONFIG = window.M17_CONFIG || {};
var ADMIN_USER = CONFIG.adminUser || 'admin';
var ADMIN_PASS_HASH = CONFIG.adminPassHash || '';
var USE_SUPABASE = !!(CONFIG.useSupabase && CONFIG.supabaseUrl && CONFIG.supabaseKey);
var SUPABASE_TABLE = CONFIG.supabaseTable || 'clientes';
var SUPABASE_APP_SETTINGS_TABLE = CONFIG.supabaseAppSettingsTable || 'app_settings';
var supabaseDb = null;
var DEFAULT_APPS = [
  { name: 'M17LIV3', needsMac: false, needsCode: false },
  { name: 'IBO PLAYER', needsMac: true, needsCode: true },
  { name: 'KDSPLAYER', needsMac: false, needsCode: false },
  { name: 'DEADPLAYER25', needsMac: false, needsCode: false },
  { name: 'SHAMELTV', needsMac: true, needsCode: true },
  { name: 'DEADSMART', needsMac: false, needsCode: false },
  { name: 'NANOMID', needsMac: false, needsCode: false },
  { name: 'VUPLAYER', needsMac: true, needsCode: true },
  { name: 'HOT IPTV', needsMac: true, needsCode: false },
  { name: 'OTRA APP NO CONOCIDA', needsMac: false, needsCode: false, isOther: true }
];
var APPS = DEFAULT_APPS.map(function(a){ return Object.assign({}, a); });
var clients = [];
if (!USE_SUPABASE) {
  try { clients = JSON.parse(localStorage.getItem('m17_clients') || '[]'); } catch(e) { clients = []; }
}
var selectedApps = [];
var deleteTargetId = null;
var renewTargetId = null;
var renewMonths = 1;
var messageTargetId = null;
var filterSvc = '';
var filterSt = '';
var activeTagFilter = '';
var CLIENT_TAG_OPTIONS = ['CONTESTA RÁPIDO Y PAGA','NO CONTESTA AL RENOVAR'];
var hasSelectedClientFilter = false;
var expandedClientCardId = '';
var showFilters = false;
var raffles = [];
var lastRaffleResult = null;
var SUPABASE_RAFFLES_TABLE = CONFIG.supabaseRafflesTable || 'sorteos';
var SUPABASE_RENEWALS_TABLE = CONFIG.supabaseRenewalsTable || 'renovaciones';
var SUPABASE_FINANCE_TABLE = CONFIG.supabaseFinanceTable || 'finanzas_movimientos';
var financeMovements = [];
var SUPABASE_MESSAGE_TEMPLATES_TABLE = CONFIG.supabaseMessageTemplatesTable || 'message_templates';
var SUPABASE_PANEL_LINKS_TABLE = CONFIG.supabasePanelLinksTable || 'panel_links';
var panelLinks = [];
var renewals = [];
var BACKUP_LAST_KEY = 'm17_last_backup_at';
var BACKUP_REMINDER_DAYS = 7;
var MFA_ENABLED = false; // Login rapido: Google Authenticator no se pide para entrar
var MFA_FORCE_SETUP = false;
var mfaMode = '';
var mfaFactorId = '';
var mfaFactorName = '';
var mfaEnrollmentData = null;
var REMEMBER_DEVICE_KEY = 'm17liv3_remember_device';
var REMEMBER_DEVICE_EMAIL_KEY = 'm17liv3_remember_email';
var autoSessionTried = false;

function initSupabase() {
  if (!USE_SUPABASE) return null;
  if (supabaseDb) return supabaseDb;
  if (!window.supabase || !window.supabase.createClient) {
    throw new Error('No se ha podido cargar Supabase. Revisa la conexión a Internet.');
  }
  supabaseDb = window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: 'm17liv3-supabase-auth'
    }
  });
  return supabaseDb;
}

function isUuid(v) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(v || '').trim());
}

function parseAppsFromDb(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === 'object') return value;
  try {
    var parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch(e) {
    return String(value).split(' | ').filter(Boolean).map(function(a){
      var obj = {};
      var mm = a.match(/MAC:([^\s]+)/); var cm = a.match(/CODE:([^\s]+)/);
      obj.mac = mm ? mm[1] : '';
      obj.code = cm ? cm[1] : '';
      obj.name = a.replace(/\s*MAC:[^\s]+/,'').replace(/\s*CODE:[^\s]+/,'').replace(/\s*\(.*?\)/,'').trim();
      var cu = a.match(/\(([^)]+)\)/); if (cu) obj.customName = cu[1];
      return obj;
    });
  }
}


// ========== ETIQUETAS CLIENTES ==========
function normalizeClientTags(value) {
  if (!value) return [];
  var arr = Array.isArray(value) ? value : String(value).split(/[,|]/);
  var seen = {};
  return arr.map(function(t){ return String(t || '').trim(); })
    .filter(Boolean)
    .filter(function(t){
      var k = t.toLowerCase();
      if (seen[k]) return false;
      seen[k] = true;
      return true;
    });
}

function clientTagsHtml(c) { return ''; }

function renderClientTagsInput(tags) {
  var box = document.getElementById('clientTagsEditor');
  var custom = document.getElementById('fCustomTags');
  if (!box) return;
  tags = normalizeClientTags(tags);
  var lower = tags.map(function(t){ return t.toLowerCase(); });
  box.innerHTML = CLIENT_TAG_OPTIONS.map(function(t){
    var selected = lower.indexOf(t.toLowerCase()) >= 0;
    return '<button type="button" class="tagPick '+(selected?'selected':'')+'" data-tag="'+esc(t)+'" onclick="toggleClientTagPick(this)">'+esc(t)+'</button>';
  }).join('');
  var extras = tags.filter(function(t){
    return CLIENT_TAG_OPTIONS.map(function(x){return x.toLowerCase();}).indexOf(t.toLowerCase()) < 0;
  });
  if (custom) custom.value = extras.join(', ');
}

function toggleClientTagPick(btn) {
  if (!btn) return;
  btn.classList.toggle('selected');
}

function getSelectedClientTags() { return []; }

function setTagFilter(tag) {
  activeTagFilter = tag || '';
  hasSelectedClientFilter = true;
  renderTagFilterBar();
  renderCards();
  var sc = document.getElementById('mainScroll');
  if (sc) sc.scrollTo({top: 200, behavior: 'smooth'});
}

function clearTagFilter() {
  activeTagFilter = '';
  renderTagFilterBar();
  renderCards();
}

function allClientTags() {
  var tags = [];
  (clients || []).forEach(function(c){ tags = tags.concat(normalizeClientTags(c.tags)); });
  return normalizeClientTags(tags).sort(function(a,b){ return a.localeCompare(b); });
}

function renderTagFilterBar() { var box = document.getElementById('tagFilterBar'); if (box) { box.innerHTML = ''; box.style.display = 'none'; } }
// ========== FIN ETIQUETAS CLIENTES ==========


var CLIENT_CODE_NOTE_RE = /\[\[M17_CLIENT_ID:([^\]]*)\]\]/;

function unpackClientStoredNotes(value) {
  var raw = String(value || '');
  var match = raw.match(CLIENT_CODE_NOTE_RE);
  var clientCode = '';
  if (match) {
    try { clientCode = decodeURIComponent(match[1] || ''); }
    catch (e) { clientCode = match[1] || ''; }
  }
  return {
    clientCode: String(clientCode || '').trim(),
    notes: raw.replace(CLIENT_CODE_NOTE_RE, '').replace(/^\s*\r?\n/, '').trim()
  };
}

function packClientStoredNotes(notes, clientCode) {
  var cleanNotes = unpackClientStoredNotes(notes).notes;
  var cleanCode = String(clientCode || '').trim();
  var marker = cleanCode ? '[[M17_CLIENT_ID:' + encodeURIComponent(cleanCode) + ']]' : '';
  return marker + (marker && cleanNotes ? '\n' : '') + cleanNotes;
}

function dbRowToClient(row) {
  var storedNotes = unpackClientStoredNotes(row.notas || '');
  return {
    id: row.id,
    clientCode: storedNotes.clientCode,
    name: row.nombre || '',
    user: row.usuario || '',
    pass: row.password || '',
    phone: row.telefono || row.phone || '',
    service: row.servicio || 'TODO',
    connections: normalizeConnections(row.conexiones),
    expiry: row.expiracion || '',
    notes: storedNotes.notes,
    tags: normalizeClientTags(row.etiquetas || row.tags || ''),
    apps: parseAppsFromDb(row.apps),
    avisoRenovacionEnviado: !!row.aviso_renovacion_enviado,
    avisoRenovacionFecha: row.aviso_renovacion_fecha || '',
    avisoRenovacionExpiracion: row.aviso_renovacion_expiracion || '',
    avisoRenovacionContestado: !!row.aviso_renovacion_contestado,
    avisoRenovacionContestadoFecha: row.aviso_renovacion_contestado_fecha || '',
    avisoRenovacionContestadoExpiracion: row.aviso_renovacion_contestado_expiracion || '',
    avisoRenovacionRespuesta: row.aviso_renovacion_respuesta || '',
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || ''
  };
}

function clientToDbPayload(c) {
  return {
    nombre: c.name || '',
    usuario: c.user || '',
    password: c.pass || '',
    telefono: c.phone || '',
    servicio: c.service || 'TODO',
    conexiones: normalizeConnections(c.connections),
    expiracion: c.expiry || null,
    apps: JSON.stringify(c.apps || []),
    notas: packClientStoredNotes(c.notes || '', c.clientCode || ''),
    etiquetas: normalizeClientTags(c.tags || []),
    aviso_renovacion_enviado: !!c.avisoRenovacionEnviado,
    aviso_renovacion_fecha: c.avisoRenovacionFecha || null,
    aviso_renovacion_expiracion: c.avisoRenovacionExpiracion || null,
    aviso_renovacion_contestado: !!c.avisoRenovacionContestado,
    aviso_renovacion_contestado_fecha: c.avisoRenovacionContestadoFecha || null,
    aviso_renovacion_contestado_expiracion: c.avisoRenovacionContestadoExpiracion || null,
    aviso_renovacion_respuesta: c.avisoRenovacionRespuesta || null,
    updated_at: new Date().toISOString()
  };
}

async function loadClientsFromStore() {
  if (!USE_SUPABASE) {
    try { clients = JSON.parse(localStorage.getItem('m17_clients') || '[]'); } catch(e) { clients = []; }
    clients = sortClientsByExpiryAsc(clients);
    return clients;
  }
  var db = initSupabase();
  var result = await db.from(SUPABASE_TABLE).select('*').order('created_at', { ascending: false });
  if (result.error) throw result.error;
  clients = sortClientsByExpiryAsc((result.data || []).map(dbRowToClient));
  return clients;
}

async function saveClientToStore(c) {
  if (!USE_SUPABASE) {
    if (!c.id) c.id = genId();
    return c;
  }
  var db = initSupabase();
  var payload = clientToDbPayload(c);
  var result;

  // Si el cliente trae un UUID existente, intentamos actualizarlo.
  // Si ese ID no existe en Supabase o no pertenece al usuario actual,
  // Supabase devuelve 0 filas. En ese caso lo tratamos como cliente nuevo.
  if (c.id && isUuid(c.id)) {
    result = await db.from(SUPABASE_TABLE).update(payload).eq('id', c.id).select('*').maybeSingle();
    if (result.error) throw result.error;
    if (result.data) return dbRowToClient(result.data);
  }

  result = await db.from(SUPABASE_TABLE).insert(payload).select('*').single();
  if (result.error) throw result.error;
  return dbRowToClient(result.data);
}

async function deleteClientFromStore(id) {
  if (!USE_SUPABASE) return true;
  var db = initSupabase();
  var result = await db.from(SUPABASE_TABLE).delete().eq('id', id);
  if (result.error) throw result.error;
  return true;
}

async function deleteAllClientsFromStore() {
  if (!USE_SUPABASE) {
    clients = [];
    saveData();
    return true;
  }
  var db = initSupabase();
  // RLS limita el borrado a los clientes del usuario autenticado.
  // La condicion evita tener que conocer todos los IDs uno por uno.
  var result = await db.from(SUPABASE_TABLE)
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000');
  if (result.error) throw result.error;
  return true;
}


// ========== RECORDAR DISPOSITIVO / SESION RAPIDA ==========
function rememberDeviceWanted() {
  var loginCb = document.getElementById('rememberDeviceLogin');
  var mfaCb = document.getElementById('rememberDeviceMfa');
  if (mfaCb) return !!mfaCb.checked;
  if (loginCb) return !!loginCb.checked;
  return true;
}

function setRememberDevice(enabled, email) {
  try {
    if (enabled) {
      localStorage.setItem(REMEMBER_DEVICE_KEY, '1');
      if (email) localStorage.setItem(REMEMBER_DEVICE_EMAIL_KEY, email);
    } else {
      localStorage.removeItem(REMEMBER_DEVICE_KEY);
      localStorage.removeItem(REMEMBER_DEVICE_EMAIL_KEY);
    }
  } catch(e) {}
}

function isRememberDeviceEnabled() {
  try { return localStorage.getItem(REMEMBER_DEVICE_KEY) === '1'; } catch(e) { return false; }
}

function syncRememberCheckboxes() {
  var remembered = isRememberDeviceEnabled();
  var loginCb = document.getElementById('rememberDeviceLogin');
  var mfaCb = document.getElementById('rememberDeviceMfa');
  if (loginCb) loginCb.checked = remembered || true;
  if (mfaCb) mfaCb.checked = loginCb ? loginCb.checked : true;
  try {
    var email = localStorage.getItem(REMEMBER_DEVICE_EMAIL_KEY) || '';
    var lu = document.getElementById('lUser');
    if (email && lu && !lu.value) lu.value = email;
  } catch(e) {}
}

function setLoginLoading(message) {
  var err = document.getElementById('loginErr');
  if (!err) return;
  err.textContent = message || 'Comprobando sesión guardada...';
  err.style.display = 'block';
}

function clearLoginLoading() {
  var err = document.getElementById('loginErr');
  if (!err) return;
  err.style.display = 'none';
}

async function checkMfaAal2() {
  var db = initSupabase();
  if (!MFA_ENABLED || !db.auth || !db.auth.mfa) return true;
  var aal = await db.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal.error) throw aal.error;
  return !!(aal.data && aal.data.currentLevel === 'aal2');
}

async function tryRestoreSupabaseSession() {
  if (!USE_SUPABASE || autoSessionTried) return false;
  autoSessionTried = true;

  try {
    syncRememberCheckboxes();
    if (!isRememberDeviceEnabled()) return false;

    var db = initSupabase();
    if (!db || !db.auth || !db.auth.getSession) return false;

    setLoginLoading('Comprobando sesión guardada...');
    var sessionRes = await db.auth.getSession();
    if (sessionRes.error) throw sessionRes.error;

    var session = sessionRes.data && sessionRes.data.session;
    if (!session) {
      clearLoginLoading();
      return false;
    }

    if (MFA_ENABLED) {
      var aal2 = await checkMfaAal2();
      if (!aal2) {
        clearLoginLoading();
        setLoginLoading('Sesión guardada encontrada. Por seguridad, introduce Google Authenticator una vez.');
        setTimeout(clearLoginLoading, 3500);
        return false;
      }
    }

    await completeSupabaseLogin(true);
    return true;
  } catch (ex) {
    clearLoginLoading();
    return false;
  }
}
// ========== FIN RECORDAR DISPOSITIVO ==========


// ========== TELÉFONO + WHATSAPP ==========
function cleanPhone(value) {
  return String(value || '').trim();
}

function whatsappPhoneNumber(value) {
  var raw = String(value || '').trim();
  if (!raw) return '';
  var n = raw.replace(/[^\d+]/g, '');
  if (n.indexOf('00') === 0) n = n.slice(2);
  if (n.indexOf('+') === 0) n = n.slice(1);
  n = n.replace(/\D/g, '');
  // Si parece móvil español sin prefijo, añadimos 34.
  if (n.length === 9 && /^[67]/.test(n)) n = '34' + n;
  return n;
}

function whatsappUrl(phone, text) {
  var n = whatsappPhoneNumber(phone);
  if (!n) return '';
  return 'https://wa.me/' + n + '?text=' + encodeURIComponent(text || '');
}

function openWhatsappToClient(clientId, type) {
  var c = getClientById ? getClientById(clientId) : clients.find(function(x){ return x.id === clientId; });
  if (!c) return;
  if (!c.phone) {
    alert('Este cliente no tiene teléfono guardado.');
    return;
  }
  loadMessageTemplates(false).then(function(){
    var txt = '';
    if (type === 'pending') {
      var r = getPendingPaymentRenewalForClient(c.id);
      txt = (c.name ? 'Hola ' + c.name + ' 👋' : 'Hola 👋') +
        '\n\nTe recuerdo que tienes un pago pendiente' +
        (r && Number(r.amount || 0) > 0 ? ' de ' + euro(r.amount) : '') +
        '.\n\nFecha de expiración: ' + formatDate(c.expiry) +
        '\n\nCuando puedas me dices y lo dejamos cerrado.';
    } else {
      txt = buildClientMessage(c, type || 'access');
    }
    var url = whatsappUrl(c.phone, txt);
    if (!url) { alert('Teléfono no válido para WhatsApp.'); return; }
    window.open(url, '_blank');
  }).catch(function(ex){
    alert('No se pudo preparar WhatsApp: ' + (ex && ex.message ? ex.message : ex));
  });
}

function clientWhatsappButtonsHtml(c, compact) {
  if (!c || !c.phone) return '';
  return '<div class="'+(compact?'whatsappActions compact':'whatsappActions')+'">' +
    '<button type="button" onclick="openWhatsappToClient(&quot;'+esc(c.id)+'&quot;,&quot;access&quot;)">&#128241; Datos</button>' +
    '<button type="button" onclick="openWhatsappToClient(&quot;'+esc(c.id)+'&quot;,&quot;expiry&quot;)">&#9200; Renovar</button>' +
    '<button type="button" onclick="openWhatsappToClient(&quot;'+esc(c.id)+'&quot;,&quot;renewed&quot;)">&#9989; OK</button>' +
    (clientHasPendingPayment(c) ? '<button type="button" onclick="openWhatsappToClient(&quot;'+esc(c.id)+'&quot;,&quot;pending&quot;)">&#128176; Pago</button>' : '') +
  '</div>';
}
// ========== FIN TELÉFONO + WHATSAPP ==========

// ========== MINI PANEL INICIO ==========

// ========== HOME OPCIÓN 1 ==========
var homeAttentionExpanded = false;
function homeGreetingText() {
  var h = new Date().getHours();
  if (h < 6) return 'Buenas noches';
  if (h < 13) return 'Buenos días';
  if (h < 20) return 'Buenas tardes';
  return 'Buenas noches';
}

function homeDateText() {
  try {
    return new Date().toLocaleDateString('es-ES', { weekday:'long', day:'numeric', month:'long' });
  } catch(e) {
    return 'Panel general';
  }
}

function clientNoRenewCurrent(c) {
  return !!(c && clientHasRenewalNotice(c) && isRenewalReplyCurrent(c) && renewalResponseValue(c) === 'no_renueva');
}

function clientAttentionReasons(c) {
  var reasons = [];
  var s = getStatus(c && c.expiry);
  var d = getDaysLeft(c && c.expiry);
  if (clientHasPendingPayment(c)) reasons.push({ label:'Pago pendiente', cls:'pay', priority:1 });
  if (s === 'exp') reasons.push({ label:'Expirado', cls:'exp', priority:2 });
  if (clientNoRenewCurrent(c)) reasons.push({ label:'No va a renovar', cls:'noRenew', priority:3 });
  if (s === 'warn') reasons.push({ label:(d === 0 ? 'Caduca hoy' : 'Caduca en ' + d + ' días'), cls:'warn', priority:4 });
  if (clientHasUnansweredRenewalNotice(c)) reasons.push({ label:'Sin contestar', cls:'noanswer', priority:5 });
  if (s === 'warn' && !clientHasRenewalNotice(c)) reasons.push({ label:'Falta avisar', cls:'advice', priority:6 });
  return reasons;
}

function clientAttentionPriority(c) {
  var reasons = clientAttentionReasons(c);
  if (!reasons.length) return 999;
  return Math.min.apply(null, reasons.map(function(r){ return r.priority; }));
}

function homeAttentionClients() {
  return sortClientsByExpiryAsc((clients || []).filter(function(c){
    return clientAttentionReasons(c).length > 0;
  })).sort(function(a,b){
    var pa = clientAttentionPriority(a);
    var pb = clientAttentionPriority(b);
    if (pa !== pb) return pa - pb;
    return clientExpirySortValue(a) - clientExpirySortValue(b);
  });
}

function homeAttentionItemHtml(c) {
  var reasons = clientAttentionReasons(c);
  var main = reasons[0] || { label:'Revisar', cls:'info' };
  var extra = reasons.slice(1, 3).map(function(r){
    return '<span class="homeReason '+r.cls+'">'+esc(r.label)+'</span>';
  }).join('');
  return '<div class="homeAttentionItem" data-id="'+esc(c.id)+'" onclick="viewClient(this.dataset.id)">' +
    '<div class="homeAttentionAvatar">'+esc(avatarLetter(c.name))+'</div>' +
    '<div class="homeAttentionInfo"><strong>'+esc(c.name)+'</strong><span>'+esc(getClientMainApp(c) || c.user || '-')+'</span><div class="homeReasonRow"><span class="homeReason '+main.cls+'">'+esc(main.label)+'</span>'+extra+'</div></div>' +
    '<button type="button" data-id="'+esc(c.id)+'" onclick="event.stopPropagation(); openRenew(this.dataset.id)">Renovar</button>' +
  '</div>';
}

function toggleHomeAttentionMore() {
  homeAttentionExpanded = !homeAttentionExpanded;
  renderHomeDashboard();
  var box = document.getElementById('homeAttentionList');
  if (box) box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function renderHomeDashboard() {
  var greet = document.getElementById('homeGreeting');
  var date = document.getElementById('homeTodayDate');
  if (greet) greet.textContent = 'Resumen de clientes';
  if (date) date.textContent = homeDateText();

  var attention = homeAttentionClients();
  var noRenew = (clients || []).filter(clientNoRenewCurrent).length;
  var noRenewEl = document.getElementById('homeNoRenewCount');
  if (noRenewEl) noRenewEl.textContent = noRenew;

  var title = document.getElementById('homeTodayTitle');
  if (title) {
    if (!attention.length) title.textContent = 'Todo bajo control';
    else if (attention.length === 1) title.textContent = '1 cliente requiere atención';
    else title.textContent = attention.length + ' clientes requieren atención';
  }

  var topToggle = document.getElementById('homeAttentionToggleTop');
  if (topToggle) topToggle.textContent = homeAttentionExpanded ? 'Ver menos' : 'Ver todos';

  var box = document.getElementById('homeAttentionList');
  if (box) {
    if (!attention.length) {
      box.innerHTML = '<div class="homeAttentionEmpty"><strong>Todo limpio por ahora</strong><span>No hay pagos pendientes, expirados ni renovaciones urgentes.</span></div>';
    } else {
      var limit = homeAttentionExpanded ? attention.length : 6;
      box.innerHTML = attention.slice(0, limit).map(homeAttentionItemHtml).join('') +
        (attention.length > 6 ? '<button class="homeAttentionMore" onclick="toggleHomeAttentionMore()">'+(homeAttentionExpanded ? 'Ver menos' : 'Ver '+(attention.length - 6)+' más')+'</button>' : '');
    }
  }
}
// ========== FIN HOME OPCIÓN 1 ==========


function updateHomeMiniPanel() {
  var set = function(id, val){ var el = document.getElementById(id); if (el) el.textContent = val; };
  var now = new Date();
  var key = now.getFullYear() + '-' + pad2(now.getMonth() + 1);
  var inMonth = function(dateValue){ return financeMonthKeyFromDate(dateValue) === key; };

  var soon = (clients || []).filter(function(c){ return getStatus(c.expiry) === 'warn'; }).length;
  var pending = (clients || []).filter(function(c){ return clientHasPendingPayment(c); }).length;
  var clientIncome = (typeof financeSumPaidRenewals === 'function') ? financeSumPaidRenewals(function(r){ return inMonth(financeRenewalDate(r)); }) : 0;
  var otherIncome = (typeof financeSumMovements === 'function') ? financeSumMovements('ingreso', function(m){ return inMonth(m.date); }) : 0;
  var expense = (typeof financeSumMovements === 'function') ? financeSumMovements('gasto', function(m){ return inMonth(m.date); }) : 0;
  var income = clientIncome + otherIncome;
  var profit = income - expense;

  set('miniSoon', soon);
  set('miniPendingPay', pending);
  set('miniMonthIncome', euro(income));
  set('miniMonthProfit', euro(profit));

  var p = document.getElementById('miniMonthProfit');
  if (p) p.style.color = profit >= 0 ? 'var(--green)' : 'var(--red)';
  if (typeof renderHomeDashboard === 'function') renderHomeDashboard();
}
// ========== FIN MINI PANEL INICIO ==========



// ========== DISEÑO APP: NAV, CARGA, CONFIRMACIONES Y PERSONALIZACIÓN ==========
var clientMoreTargetId = '';
var prettyConfirmCallback = null;
var CUSTOMIZATION_KEY = 'm17_app_customization_v1';

function setBottomNavActive(key) {
  try {
    Array.prototype.slice.call(document.querySelectorAll('.bottomNavItem')).forEach(function(btn){
      btn.classList.toggle('active', btn.getAttribute('data-nav') === key);
    });
  } catch(e) {}
}

// Cierra cualquier ventana, ficha o panel antes de cambiar de sección desde
// la barra inferior. Así nunca quedan dos apartados abiertos a la vez.
var sheetOpenToken = 0;
function closeAllNavigationPanels() {
  sheetOpenToken += 1;

  try {
    Array.prototype.slice.call(document.querySelectorAll('.sheet.open')).forEach(function(sheet){
      sheet.classList.remove('open');
      sheet.setAttribute('aria-hidden', 'true');
    });

    // El panel Menú está elevado para no quedar bajo la navegación. Al cerrarlo,
    // se fuerza también su estado oculto y se reinicia su desplazamiento.
    var menuSheet = document.getElementById('menuSheet');
    if (menuSheet) {
      menuSheet.classList.remove('open');
      menuSheet.setAttribute('aria-hidden', 'true');
      menuSheet.scrollTop = 0;
    }

    Array.prototype.slice.call(document.querySelectorAll('.sheet-overlay')).forEach(function(overlay){
      overlay.classList.remove('active');
      overlay.style.display = 'none';
      if (overlay.dataset) overlay.dataset.closeToken = '';
    });
  } catch(e) {}

  // Restablece ventanas especiales que pueden haber cambiado su z-index.
  var editRenewalSheet = document.getElementById('editRenewalSheet');
  if (editRenewalSheet) editRenewalSheet.style.zIndex = '';
}

function navHome() {
  closeAllNavigationPanels();
  setBottomNavActive('home');
  if (typeof homeAttentionExpanded !== 'undefined') homeAttentionExpanded = false;
  filterSt = '';
  filterSvc = '';
  activeTagFilter = '';
  expandedClientCardId = '';
  hasSelectedClientFilter = false;
  var main = document.getElementById('mainScroll');
  if (main) main.classList.remove('clientsViewActive');
  var sb = document.getElementById('searchBox');
  if (sb) sb.value = '';
  renderTagFilterBar();
  if (typeof renderHomeDashboard === 'function') renderHomeDashboard();
  var container = document.getElementById('cardsContainer');
  if (container) container.innerHTML = '';
  var empty = document.getElementById('emptyState');
  if (empty) empty.style.display = 'none';
  var bar = document.getElementById('activeFilterBar');
  if (bar) bar.style.display = 'none';
  var results = document.getElementById('homeResultsBlock');
  if (results) results.style.display = 'none';
  var sc = document.getElementById('mainScroll');
  refreshPanelLinksSoon();
  if (sc) sc.scrollTo({top: 0, behavior: 'smooth'});
}

function navClients() {
  closeAllNavigationPanels();
  try { if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur(); } catch(e) {}
  setBottomNavActive('clients');
  var main = document.getElementById('mainScroll');
  if (main) main.classList.add('clientsViewActive');
  filterSt = '';
  filterSvc = '';
  activeTagFilter = '';
  expandedClientCardId = '';
  hasSelectedClientFilter = true;
  var search = document.getElementById('searchBox');
  if (search) search.value = '';
  document.querySelectorAll('[data-svc]').forEach(function(p){ p.classList.remove('active'); });
  var allSvc = document.querySelector('[data-svc=""]');
  if (allSvc) allSvc.classList.add('active');
  var results = document.getElementById('homeResultsBlock');
  if (results) results.style.display = 'block';
  var bar = document.getElementById('activeFilterBar');
  if (bar) bar.style.display = 'none';
  syncClientQuickFilters();
  renderTagFilterBar();
  renderCards();
  if (main) main.scrollTo({top: 0, behavior: 'smooth'});
}

function navBalance() {
  closeAllNavigationPanels();
  setBottomNavActive('balance');
  openFinanceBalance();
}

function navCartelera() {
  closeAllNavigationPanels();
  setBottomNavActive('cartelera');
  openCartelera();
}

function navMenu() {
  closeAllNavigationPanels();
  setBottomNavActive('menu');
  openMenu();
}


function openPromps() {
  closeSheet('menuSheet','menuOverlay');
  try { dailyPromptRefreshDate(); } catch(e) {}
  try { eventPromptRefreshDate(); } catch(e) {}
  openSheet('prompsSheet','prompsOverlay');
}


var clientBrowserAllList = [];
var clientBrowserList = [];
var clientBrowserIndex = 0;
var clientBrowserSearchTerm = '';
var clientBrowserTouchStartX = 0;
var clientBrowserTouchStartY = 0;

function openClientBrowser(startId) {
  clientBrowserAllList = sortClientsByExpiryAsc((clients || []).slice());
  clientBrowserSearchTerm = '';
  clientBrowserList = clientBrowserAllList.slice();
  if (!clientBrowserList.length) {
    showToast('No hay clientes para mostrar', 'warning');
    return;
  }
  clientBrowserIndex = 0;
  if (startId) {
    var idx = clientBrowserList.findIndex(function(c){ return String(c.id) === String(startId); });
    if (idx >= 0) clientBrowserIndex = idx;
  }
  renderClientBrowser();
  openSheet('clientBrowserSheet','clientBrowserOverlay');
  setTimeout(function(){
    setupClientBrowserSwipe();
    var input = document.getElementById('clientBrowserSearch');
    if (input) input.value = '';
  }, 80);
}


function clientBrowserMatchesSearch(c, term) {
  if (!term) return true;
  term = String(term || '').toLowerCase().trim();
  if (!term) return true;
  var appsText = (c.apps || []).map(function(a){
    return [a.name, a.customName, a.mac, a.code].filter(Boolean).join(' ');
  }).join(' ');
  var haystack = [
    c.name,
    c.clientCode,
    c.user,
    c.pass,
    c.phone,
    c.service,
    formatDate(c.expiry),
    clientBrowserStatusText(c),
    appsText
  ].filter(Boolean).join(' ').toLowerCase();
  return haystack.indexOf(term) >= 0;
}

function clientBrowserApplySearch(keepCurrent) {
  var currentId = keepCurrent && clientBrowserList[clientBrowserIndex] ? clientBrowserList[clientBrowserIndex].id : '';
  clientBrowserList = clientBrowserAllList.filter(function(c){ return clientBrowserMatchesSearch(c, clientBrowserSearchTerm); });
  if (currentId) {
    var idx = clientBrowserList.findIndex(function(c){ return String(c.id) === String(currentId); });
    clientBrowserIndex = idx >= 0 ? idx : 0;
  } else {
    clientBrowserIndex = 0;
  }
  renderClientBrowser('next');
}

function clientBrowserSearchChanged() {
  var input = document.getElementById('clientBrowserSearch');
  clientBrowserSearchTerm = input ? input.value.trim() : '';
  var clearBtn = document.getElementById('clientBrowserSearchClear');
  if (clearBtn) clearBtn.style.display = clientBrowserSearchTerm ? 'flex' : 'none';
  clientBrowserApplySearch(false);
}

function clientBrowserClearSearch() {
  var input = document.getElementById('clientBrowserSearch');
  if (input) input.value = '';
  clientBrowserSearchTerm = '';
  var clearBtn = document.getElementById('clientBrowserSearchClear');
  if (clearBtn) clearBtn.style.display = 'none';
  clientBrowserApplySearch(false);
}


function setupClientBrowserSwipe() {
  var stage = document.getElementById('clientBrowserStage');
  if (!stage || stage.dataset.swipeReady === '1') return;
  stage.dataset.swipeReady = '1';
  stage.addEventListener('touchstart', function(e){
    if (!e.touches || !e.touches.length) return;
    clientBrowserTouchStartX = e.touches[0].clientX;
    clientBrowserTouchStartY = e.touches[0].clientY;
  }, { passive: true });
  stage.addEventListener('touchend', function(e){
    if (!e.changedTouches || !e.changedTouches.length) return;
    var dx = e.changedTouches[0].clientX - clientBrowserTouchStartX;
    var dy = e.changedTouches[0].clientY - clientBrowserTouchStartY;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      if (dx < 0) clientBrowserNext(); else clientBrowserPrev();
    }
  }, { passive: true });
}

function clientBrowserPrev() {
  if (!clientBrowserList.length) return;
  if (clientBrowserIndex > 0) clientBrowserIndex--;
  else clientBrowserIndex = clientBrowserList.length - 1;
  renderClientBrowser('prev');
}

function clientBrowserNext() {
  if (!clientBrowserList.length) return;
  if (clientBrowserIndex < clientBrowserList.length - 1) clientBrowserIndex++;
  else clientBrowserIndex = 0;
  renderClientBrowser('next');
}

function clientBrowserOpenFull(id) {
  closeSheet('clientBrowserSheet','clientBrowserOverlay');
  setTimeout(function(){ viewClient(id); }, 260);
}

function clientBrowserEdit(id) {
  closeSheet('clientBrowserSheet','clientBrowserOverlay');
  setTimeout(function(){ editClient(id); }, 260);
}

function clientBrowserDelete(id) {
  var c = clients.find(function(x){ return x.id === id; });
  if (!c) {
    showToast('No se ha encontrado el cliente', 'error');
    return;
  }
  closeSheet('clientBrowserSheet','clientBrowserOverlay');
  setTimeout(function(){
    showPrettyConfirm({
      title: 'Eliminar cliente',
      message: 'Vas a borrar a "' + c.name + '". Esta acción no se puede deshacer.',
      confirmText: 'Eliminar',
      danger: true,
      onConfirm: async function(){
        await deleteClientFromStore(id);
        clients = clients.filter(function(x){ return x.id !== id; });
        clientBrowserAllList = clientBrowserAllList.filter(function(x){ return x.id !== id; });
        clientBrowserList = clientBrowserList.filter(function(x){ return x.id !== id; });
        if (clientBrowserIndex >= clientBrowserList.length) clientBrowserIndex = Math.max(0, clientBrowserList.length - 1);
        saveData();
        renderCards();
        updateStats();
        if (typeof updateHomeMiniPanel === 'function') updateHomeMiniPanel();
        if (typeof renderTagFilterBar === 'function') renderTagFilterBar();
        showToast('Cliente eliminado');
      }
    });
  }, 260);
}

function clientBrowserRenew(id) {
  closeSheet('clientBrowserSheet','clientBrowserOverlay');
  setTimeout(function(){ openRenew(id); }, 260);
}

function clientBrowserMessages(id) {
  closeSheet('clientBrowserSheet','clientBrowserOverlay');
  setTimeout(function(){ openClientMessages(id); }, 260);
}

function clientBrowserStatusText(c) {
  var s = getStatus(c && c.expiry);
  var d = getDaysLeft(c && c.expiry);
  if (s === 'exp') return 'Expirado hace ' + Math.abs(d) + ' día(s)';
  if (s === 'warn') return d === 0 ? 'Caduca hoy' : 'Caduca en ' + d + ' día(s)';
  return 'Activo hasta ' + formatDate(c.expiry);
}

function clientBrowserCardHtml(c, direction) {
  if (!c) return '<div class="emptyMini">No hay cliente seleccionado.</div>';
  var svcLabel = c.service === 'ESPANA' ? 'ESPAÑA' : esc(c.service || '-');
  var status = getStatus(c.expiry);
  var heroClass = clientHasPendingPayment(c) ? 'pending' : (status === 'exp' ? 'expired' : (status === 'warn' ? 'warning' : 'active'));
  var statusLabel = clientHasPendingPayment(c) ? 'Pago pendiente' : (status === 'exp' ? 'Expirado' : (status === 'warn' ? 'Expira pronto' : 'Activo'));
  var mainApp = getClientMainApp(c);
  var days = getDaysLeft(c.expiry);
  var daysChip = status === 'exp' ? ('Hace ' + Math.abs(days) + 'd') : (status === 'warn' ? (days === 0 ? 'Hoy' : days + 'd') : 'OK');

  var tags = '';
  tags += '<span class="clientCleanTag svc ' + (c.service === 'TODO' ? 'todo' : 'esp') + '">' + svcLabel + '</span>';
  tags += '<span class="clientCleanTag days">' + esc(daysChip) + '</span>';
  if (clientHasPendingPayment(c)) tags += '<span class="clientCleanTag pay">Pago pendiente</span>';
  if (clientHasRenewalNotice(c)) tags += '<span class="clientCleanTag advised">Avisado</span>';
  if (c.avisoRenovacionContestado || c.aviso_renovacion_contestado) tags += '<span class="clientCleanTag answered">Contestó</span>';
  var r = renewalResponseValue ? renewalResponseValue(c) : (c.avisoRenovacionRespuesta || c.aviso_renovacion_respuesta || '');
  if (r === 'renueva') tags += '<span class="clientCleanTag renewYes">Renueva</span>';
  else if (r === 'no_renueva') tags += '<span class="clientCleanTag renewNo">No renueva</span>';
  else if (clientHasRenewalNotice(c) && !(c.avisoRenovacionContestado || c.aviso_renovacion_contestado)) tags += '<span class="clientCleanTag noanswer">Sin contestar</span>';

  var html = '';
  html += '<div class="clientBrowserCardShell clientCleanShell ' + heroClass + ' ' + (direction === 'prev' ? 'fromLeft' : 'fromRight') + '">';
  html +=   '<div class="clientCleanCard ' + heroClass + '">';
  html +=     '<div class="clientCleanHeader">';
  html +=       '<div class="clientCleanIdentity">';
  html +=         '<div class="clientCleanAvatar">' + esc(avatarLetter(c.name)) + '</div>';
  html +=         '<div class="clientCleanMain">';
  html +=           '<div class="clientCleanNameRow"><h4>' + esc(c.name) + '</h4><span class="clientCleanMiniTag">' + svcLabel + '</span></div>';
  html +=           '<div class="clientCleanSub">' + esc(mainApp || '-') + '</div>';
  html +=         '</div>';
  html +=       '</div>';
  html +=       '<div class="clientCleanStatus ' + heroClass + '"><span>' + esc(statusLabel) + '</span><strong>' + esc(daysChip) + '</strong></div>';
  html +=     '</div>';
  html +=     '<div class="clientCleanExpiry">';
  html +=       '<div><small>Estado</small><strong>' + esc(clientBrowserStatusText(c)) + '</strong></div>';
  html +=       '<div><small>Expira</small><strong>' + formatDate(c.expiry) + '</strong></div>';
  html +=     '</div>';
  html +=     '<div class="clientCleanTags">' + tags + '</div>';
  html +=   '</div>';

  html += renewalNoticeHtml(c, 'view');
  html += pendingPaymentNoticeHtml(c, 'view');

  html +=   '<div class="clientCleanSection">';
  html +=     '<div class="clientCleanSectionTitle">Datos rápidos</div>';
  html +=     '<div class="clientCleanQuickGrid">';
  html +=       premiumDataCard('ID del cliente', c.clientCode || 'Sin asignar', c.clientCode || '', 'green');
  html +=       premiumDataCard('Usuario', c.user || '-', c.user || '', 'cyan');
  html +=       premiumDataCard('Contraseña', c.pass || '-', c.pass || '', '');
  if (c.phone) html += premiumDataCard('Teléfono', c.phone, c.phone, 'green');
  html +=       premiumDataCard('Servicio', svcLabel, '', '');
  html +=     '</div>';
  html +=   '</div>';

  if ((c.apps || []).length) {
    html += '<div class="clientCleanSection">';
    html +=   '<div class="clientCleanSectionTitle">Apps instaladas</div><div class="clientCleanApps">';
    (c.apps || []).slice(0, 5).forEach(function(a, i){
      html += '<div class="clientCleanAppPill"><strong>' + esc(a.customName || a.name || '-') + '</strong>' + (i === 0 ? '<span>Principal</span>' : '') + '</div>';
    });
    if ((c.apps || []).length > 5) html += '<div class="clientCleanAppMore">+' + ((c.apps || []).length - 5) + ' más</div>';
    html += '</div></div>';
  }

  html += '<div class="clientCleanActions">';
  html +=   '<button class="primary" data-id="' + esc(c.id) + '" onclick="clientBrowserRenew(this.dataset.id)">&#8635; Renovar</button>';
  html +=   '<button data-id="' + esc(c.id) + '" onclick="clientBrowserMessages(this.dataset.id)">&#128203; Msg</button>';
  html +=   '<button data-id="' + esc(c.id) + '" onclick="clientBrowserOpenFull(this.dataset.id)">&#128065; Ver ficha</button>';
  html +=   '<button data-id="' + esc(c.id) + '" onclick="clientBrowserEdit(this.dataset.id)">&#9998; Editar</button>';
  html +=   '<button class="danger" data-id="' + esc(c.id) + '" onclick="clientBrowserDelete(this.dataset.id)">&#128465; Borrar</button>';
  html += '</div>';
  html += '<div class="clientBrowserHint">Desliza para cambiar de cliente</div>';
  html += '</div>';
  return html;
}


function renderClientBrowser(direction) {
  var stage = document.getElementById('clientBrowserStage');
  var counter = document.getElementById('clientBrowserCounter');
  if (!stage) return;
  if (!clientBrowserList.length) {
    var total = clientBrowserAllList.length || 0;
    stage.innerHTML = '<div class="clientBrowserNoResults"><div class="ico">&#128269;</div><strong>No hay resultados</strong><span>Prueba con otro nombre, usuario, teléfono o app.</span></div>';
    if (counter) counter.textContent = clientBrowserSearchTerm ? ('0 / ' + total) : '0 / 0';
    return;
  }
  if (clientBrowserIndex < 0) clientBrowserIndex = 0;
  if (clientBrowserIndex >= clientBrowserList.length) clientBrowserIndex = clientBrowserList.length - 1;
  var c = clientBrowserList[clientBrowserIndex];
  if (counter) counter.textContent = (clientBrowserIndex + 1) + ' / ' + clientBrowserList.length + (clientBrowserSearchTerm ? ' filtrados' : '');
  stage.innerHTML = clientBrowserCardHtml(c, direction || 'next');
}


// ========== LISTAS DESDE PANTALLA PRINCIPAL ==========
var homeStatusListType = '';

function homeStatusListConfig(type) {
  if (type === 'warn') return {
    title: 'Caducan pronto',
    intro: 'Clientes que caducan en 15 días o menos.',
    cls: 'warn',
    empty: 'No hay clientes que caduquen pronto.',
    filter: function(c){ return getStatus(c.expiry) === 'warn'; }
  };
  if (type === 'exp') return {
    title: 'Expirados',
    intro: 'Clientes con el servicio ya caducado.',
    cls: 'expired',
    empty: 'No hay clientes expirados.',
    filter: function(c){ return getStatus(c.expiry) === 'exp'; }
  };
  if (type === 'paypend') return {
    title: 'Pagos pendientes',
    intro: 'Clientes con alguna renovación marcada como paga más tarde.',
    cls: 'pending',
    empty: 'No hay pagos pendientes.',
    filter: function(c){ return clientHasPendingPayment(c); }
  };
  return {
    title: 'Clientes',
    intro: 'Listado de clientes.',
    cls: '',
    empty: 'No hay clientes.',
    filter: function(){ return true; }
  };
}

function openHomeStatusList(type) {
  homeStatusListType = type || '';
  var input = document.getElementById('homeStatusListSearch');
  if (input) input.value = '';
  renderHomeStatusList();
  openSheet('homeStatusListSheet','homeStatusListOverlay');
  setTimeout(function(){ var inp = document.getElementById('homeStatusListSearch'); if (inp) inp.focus(); }, 260);
}

function clearHomeStatusListSearch() {
  var input = document.getElementById('homeStatusListSearch');
  if (input) input.value = '';
  renderHomeStatusList();
}

function homeStatusListSearchMatch(c, term) {
  if (!term) return true;
  term = String(term || '').toLowerCase().trim();
  var appsText = (c.apps || []).map(function(a){
    return [a.name, a.customName, a.mac, a.code].filter(Boolean).join(' ');
  }).join(' ');
  var text = [c.name, c.user, c.pass, c.phone, c.service, formatDate(c.expiry), getClientMainApp(c), appsText].filter(Boolean).join(' ').toLowerCase();
  return text.indexOf(term) >= 0;
}

function homeStatusListSubtitle(c, type) {
  if (type === 'warn') {
    var d = getDaysLeft(c.expiry);
    return d === 0 ? 'Caduca hoy' : 'Caduca en ' + d + ' día(s)';
  }
  if (type === 'exp') {
    var ex = Math.abs(getDaysLeft(c.expiry));
    return 'Expirado hace ' + ex + ' día(s)';
  }
  if (type === 'paypend') {
    var r = getPendingPaymentRenewalForClient(c.id);
    return r ? ('Pago pendiente' + (Number(r.amount || 0) > 0 ? ' · ' + euro(r.amount) : '')) : 'Pago pendiente';
  }
  return clientBrowserStatusText(c);
}

function homeStatusListItemHtml(c, type) {
  var svcLabel = c.service === 'ESPANA' ? 'ESPAÑA' : esc(c.service || '-');
  var actions = '';
  if (type === 'paypend') {
    var pendingRenewal = getPendingPaymentRenewalForClient(c.id);
    actions = '<div class="homeStatusListActions homeStatusListActionsPaidOnly">' +
      '<button class="paidOnlyBtn" data-id="'+esc(c.id)+'" data-renewal-id="'+esc(pendingRenewal ? pendingRenewal.id : '')+'" onclick="homeStatusListMarkPaid(this.dataset.id, this.dataset.renewalId, this)">✓ Pagado</button>' +
    '</div>';
  } else if (type === 'warn') {
    actions = '<div class="homeStatusListActions homeStatusListActionsWarnOnly">' +
      '<button data-id="'+esc(c.id)+'" onclick="homeStatusListRenew(this.dataset.id)">Renovar</button>' +
      '<button data-id="'+esc(c.id)+'" onclick="homeStatusListMessages(this.dataset.id)">Msg</button>' +
      '<button data-id="'+esc(c.id)+'" onclick="homeStatusListSetRenewalNotice(this.dataset.id, this)">Marcar avisado</button>' +
      '<button data-id="'+esc(c.id)+'" onclick="homeStatusListSetRenewalReply(this.dataset.id, &quot;&quot;, this)">Marcar contestado</button>' +
      '<button class="noAnswerBtn" data-id="'+esc(c.id)+'" onclick="homeStatusListSetRenewalNoReply(this.dataset.id, this)">No contestado</button>' +
      '<button class="willRenewBtn" data-id="'+esc(c.id)+'" onclick="homeStatusListSetRenewalReply(this.dataset.id, &quot;renueva&quot;, this)">Va a renovar</button>' +
      '<button class="noRenewBtn" data-id="'+esc(c.id)+'" onclick="homeStatusListSetRenewalReply(this.dataset.id, &quot;no_renueva&quot;, this)">No va a renovar</button>' +
    '</div>';
  } else {
    actions = '<div class="homeStatusListActions">' +
      '<button data-id="'+esc(c.id)+'" onclick="homeStatusListOpenFull(this.dataset.id)">Ver</button>' +
      '<button data-id="'+esc(c.id)+'" onclick="homeStatusListRenew(this.dataset.id)">Renovar</button>' +
      '<button data-id="'+esc(c.id)+'" onclick="homeStatusListMessages(this.dataset.id)">Msg</button>' +
      '<button data-id="'+esc(c.id)+'" onclick="homeStatusListEdit(this.dataset.id)">Editar</button>' +
      '<button data-id="'+esc(c.id)+'" onclick="homeStatusListMore(this.dataset.id)">⋮</button>' +
    '</div>';
  }
  return '<div class="homeStatusListItem '+esc(type || '')+'">' +
    '<div class="homeStatusListAvatar">'+esc(avatarLetter(c.name))+'</div>' +
    '<div class="homeStatusListInfo">' +
      '<strong>'+esc(c.name)+'</strong>' +
      '<span>'+esc(getClientMainApp(c) || c.user || '-')+'</span>' +
      '<div class="homeStatusListBadges"><span class="badge '+(c.service==='TODO'?'badgeTodo':'badgeEs')+'">'+svcLabel+'</span>'+statusBadge(c.expiry)+(clientHasPendingPayment(c)?' <span class="badge badgePayPending">Pago pendiente</span>':'')+(type === 'warn' ? renewalFullTagsHtml(c) : renewalReplyBadgeHtml(c))+'</div>' +
      '<small>'+esc(homeStatusListSubtitle(c, type))+' · Expira: '+formatDate(c.expiry)+'</small>' +
    '</div>' +
    actions +
  '</div>';
}

function renderHomeStatusList() {
  var cfg = homeStatusListConfig(homeStatusListType);
  var title = document.getElementById('homeStatusListTitle');
  var intro = document.getElementById('homeStatusListIntro');
  var content = document.getElementById('homeStatusListContent');
  var input = document.getElementById('homeStatusListSearch');
  if (title) title.textContent = cfg.title;
  if (intro) intro.innerHTML = '<strong>'+esc(cfg.title)+'</strong><span>'+esc(cfg.intro)+'</span>';
  if (!content) return;
  var term = input ? input.value.trim() : '';
  var list = sortClientsByExpiryAsc((clients || []).filter(cfg.filter)).filter(function(c){ return homeStatusListSearchMatch(c, term); });
  if (!list.length) {
    content.innerHTML = '<div class="homeStatusListEmpty"><div class="ico">&#128064;</div><strong>'+esc(term ? 'No hay resultados' : cfg.empty)+'</strong><span>'+esc(term ? 'Prueba con otra búsqueda dentro de esta lista.' : 'Puedes volver al inicio o revisar el botón Clientes.')+'</span></div>';
    return;
  }
  content.innerHTML = list.map(function(c){ return homeStatusListItemHtml(c, homeStatusListType); }).join('');
}

function homeStatusListOpenFull(id) {
  closeSheet('homeStatusListSheet','homeStatusListOverlay');
  setTimeout(function(){ viewClient(id); }, 260);
}
function homeStatusListRenew(id) {
  closeSheet('homeStatusListSheet','homeStatusListOverlay');
  setTimeout(function(){ openRenew(id); }, 260);
}
function homeStatusListMessages(id) {
  closeSheet('homeStatusListSheet','homeStatusListOverlay');
  setTimeout(function(){ openClientMessages(id); }, 260);
}
function homeStatusListEdit(id) {
  closeSheet('homeStatusListSheet','homeStatusListOverlay');
  setTimeout(function(){ editClient(id); }, 260);
}
function homeStatusListMore(id) {
  closeSheet('homeStatusListSheet','homeStatusListOverlay');
  setTimeout(function(){ openClientMoreActions(id); }, 260);
}


async function homeStatusListSetRenewalNotice(id, btn) {
  await toggleRenewalNotice(id, true, btn);
  renderHomeStatusList();
  if (typeof updateStats === 'function') updateStats();
  if (typeof updateHomeMiniPanel === 'function') updateHomeMiniPanel();
}


async function homeStatusListSetRenewalNoReply(id, btn) {
  var c = clients.find(function(x){ return x.id === id; });
  if (!c) return;
  var oldText = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }

  var now = new Date().toISOString();
  if (!isRenewalNoticeCurrent(c)) {
    c.avisoRenovacionEnviado = true;
    c.avisoRenovacionFecha = now;
    c.avisoRenovacionExpiracion = c.expiry || null;
  }

  c.avisoRenovacionContestado = false;
  c.avisoRenovacionContestadoFecha = null;
  c.avisoRenovacionContestadoExpiracion = null;
  c.avisoRenovacionRespuesta = null;

  try {
    var saved = await saveClientToStore(c);
    var idx = clients.findIndex(function(x){ return x.id === id; });
    if (idx >= 0) clients[idx] = saved;
    saveData();
    renderCards();
    renderHomeStatusList();
    if (typeof updateStats === 'function') updateStats();
    if (typeof updateHomeMiniPanel === 'function') updateHomeMiniPanel();
    if (typeof showToast === 'function') showToast('Marcado como no contestado');
  } catch(ex) {
    if (typeof showToast === 'function') showToast('Error al guardar no contestado: ' + ex.message, 'error'); else alert('Error al guardar no contestado: ' + ex.message);
    if (btn) { btn.disabled = false; btn.textContent = oldText; }
  }
}

async function homeStatusListSetRenewalReply(id, response, btn) {
  var c = clients.find(function(x){ return x.id === id; });
  if (!c) return;
  var oldText = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }

  var now = new Date().toISOString();
  if (!isRenewalNoticeCurrent(c)) {
    c.avisoRenovacionEnviado = true;
    c.avisoRenovacionFecha = now;
    c.avisoRenovacionExpiracion = c.expiry || null;
  }
  c.avisoRenovacionContestado = true;
  c.avisoRenovacionContestadoFecha = now;
  c.avisoRenovacionContestadoExpiracion = c.expiry || null;
  c.avisoRenovacionRespuesta = response || null;

  try {
    var saved = await saveClientToStore(c);
    var idx = clients.findIndex(function(x){ return x.id === id; });
    if (idx >= 0) clients[idx] = saved;
    saveData();
    renderCards();
    renderHomeStatusList();
    if (typeof updateStats === 'function') updateStats();
    if (typeof updateHomeMiniPanel === 'function') updateHomeMiniPanel();
    if (typeof showToast === 'function') {
      showToast(response === 'renueva' ? 'Marcado: va a renovar' : (response === 'no_renueva' ? 'Marcado: no va a renovar' : 'Cliente marcado como contestado'));
    }
  } catch(ex) {
    if (typeof showToast === 'function') showToast('Error al guardar contestación: ' + ex.message, 'error'); else alert('Error al guardar contestación: ' + ex.message);
    if (btn) { btn.disabled = false; btn.textContent = oldText; }
  }
}

async function homeStatusListMarkPaid(clientId, renewalId, btn) {
  var renewal = renewalId ? (renewals || []).find(function(r){ return String(r.id) === String(renewalId); }) : null;
  if (!renewal && clientId) renewal = getPendingPaymentRenewalForClient(clientId);
  if (!renewal) {
    showToast('No se ha encontrado el pago pendiente', 'error');
    renderHomeStatusList();
    return;
  }
  await markRenewalAsPaid(renewal.id, btn);
  renderHomeStatusList();
  updateStats();
  updateHomeMiniPanel();
  refreshPanelLinksSoon();
}
// ========== FIN LISTAS DESDE PANTALLA PRINCIPAL ==========


function showElegantLoading(message) {
  var ov = document.getElementById('loadingOverlay');
  var txt = document.getElementById('loadingText');
  if (txt) txt.textContent = message || 'Cargando...';
  if (ov) {
    ov.style.display = 'flex';
    setTimeout(function(){ ov.classList.add('active'); }, 10);
  }
}

function hideElegantLoading() {
  var ov = document.getElementById('loadingOverlay');
  if (!ov) return;
  ov.classList.remove('active');
  setTimeout(function(){ ov.style.display = 'none'; }, 260);
}

function showPrettyConfirm(opts) {
  opts = opts || {};
  prettyConfirmCallback = typeof opts.onConfirm === 'function' ? opts.onConfirm : null;
  var title = document.getElementById('confirmTitle');
  var msg = document.getElementById('confirmMessage');
  var btn = document.getElementById('confirmOkBtn');
  if (title) title.textContent = opts.title || 'Confirmar acción';
  if (msg) msg.textContent = opts.message || '¿Quieres continuar?';
  if (btn) {
    btn.textContent = opts.confirmText || 'Confirmar';
    btn.className = 'btnFull ' + (opts.danger ? 'danger' : 'primary');
  }
  openSheet('confirmSheet','confirmOverlay');
}

function closePrettyConfirm() {
  prettyConfirmCallback = null;
  closeSheet('confirmSheet','confirmOverlay');
}

async function runPrettyConfirm() {
  var cb = prettyConfirmCallback;
  prettyConfirmCallback = null;
  closeSheet('confirmSheet','confirmOverlay');
  if (cb) {
    try { await cb(); }
    catch(ex) { if (typeof showToast === 'function') showToast('Error: ' + (ex && ex.message ? ex.message : ex), 'error'); }
  }
}

function ensureClientMoreDeleteButton() {
  var list = document.querySelector('#clientMoreSheet .premiumOptionList');
  if (!list) return null;

  // "Editar" ya está en la ficha desplegada. En "Más" solo debe quedar borrar.
  Array.prototype.slice.call(list.querySelectorAll('button')).forEach(function(optionBtn){
    if (!optionBtn.matches('[data-client-more-delete="true"], .clientMoreDeleteBtn')) {
      optionBtn.remove();
    }
  });

  var btn = list.querySelector('[data-client-more-delete="true"], .clientMoreDeleteBtn');
  if (!btn) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'danger clientMoreDeleteBtn';
    btn.setAttribute('data-client-more-delete', 'true');
    btn.innerHTML = '<span>&#128465;</span><strong>Eliminar cliente</strong><small>Se pedirá confirmación antes de borrarlo</small>';
    btn.addEventListener('click', clientMoreDelete);
    list.appendChild(btn);
  }

  btn.style.setProperty('display', 'grid', 'important');
  btn.style.setProperty('visibility', 'visible', 'important');
  btn.style.setProperty('opacity', '1', 'important');
  return btn;
}

function openClientMoreActions(id) {
  clientMoreTargetId = id || '';
  var c = clients.find(function(x){ return x.id === clientMoreTargetId; });
  var title = document.getElementById('clientMoreTitle');
  if (title) title.textContent = c ? ('Más opciones · ' + c.name) : 'Más opciones';
  ensureClientMoreDeleteButton();
  openSheet('clientMoreSheet','clientMoreOverlay');

  // Repite la comprobación tras la animación por si el navegador restauró HTML en caché.
  setTimeout(ensureClientMoreDeleteButton, 60);
}

function clientMoreEdit() {
  var id = clientMoreTargetId;
  closeSheet('clientMoreSheet','clientMoreOverlay');
  if (id) editClient(id);
}

function clientMoreCopy(kind) {
  var c = clients.find(function(x){ return x.id === clientMoreTargetId; });
  if (!c) return;
  var txt = kind === 'pass' ? (c.pass || '') : (c.user || '');
  if (!txt) { showToast(kind === 'pass' ? 'No hay contraseña para copiar' : 'No hay usuario para copiar', 'error'); return; }
  var fakeBtn = { textContent:'', classList:{add:function(){},remove:function(){}} };
  copyText(txt, fakeBtn);
  showToast(kind === 'pass' ? 'Contraseña copiada' : 'Usuario copiado');
}

function clientMoreDelete() {
  var id = clientMoreTargetId;
  var c = clients.find(function(x){ return x.id === id; });
  if (!c) {
    showToast('No se ha encontrado el cliente', 'error');
    return;
  }
  closeSheet('clientMoreSheet','clientMoreOverlay');
  setTimeout(function(){
    showPrettyConfirm({
      title: 'Eliminar cliente',
      message: '¿Seguro que quieres eliminar a "' + c.name + '"? Se borrará de forma permanente y esta acción no se puede deshacer.',
      confirmText: 'Sí, eliminar',
      danger: true,
      onConfirm: async function(){
        await deleteClientFromStore(id);
        clients = clients.filter(function(x){ return x.id !== id; });
        expandedClientCardId = '';
        clientMoreTargetId = '';
        clientBrowserAllList = (clientBrowserAllList || []).filter(function(x){ return x.id !== id; });
        clientBrowserList = (clientBrowserList || []).filter(function(x){ return x.id !== id; });
        saveData();
        renderCards();
        updateStats();
        if (typeof updateHomeMiniPanel === 'function') updateHomeMiniPanel();
        if (typeof renderTagFilterBar === 'function') renderTagFilterBar();
        showToast('Cliente eliminado correctamente');
      }
    });
  }, 180);
}

function openDelete(id) {
  var c = clients.find(function(x){ return x.id === id; });
  showPrettyConfirm({
    title: 'Eliminar cliente',
    message: c ? ('Vas a borrar a "' + c.name + '". Esta acción no se puede deshacer.') : 'Esta acción no se puede deshacer.',
    confirmText: 'Eliminar',
    danger: true,
    onConfirm: async function(){
      await deleteClientFromStore(id);
      clients = clients.filter(function(x){ return x.id !== id; });
      saveData();
      renderCards();
      updateStats();
      showToast('Cliente eliminado');
    }
  });
}

function getCustomization() {
  try { return JSON.parse(localStorage.getItem(CUSTOMIZATION_KEY) || '{}') || {}; }
  catch(e) { return {}; }
}

function saveCustomizationLocal(c) {
  try { localStorage.setItem(CUSTOMIZATION_KEY, JSON.stringify(c || {})); } catch(e) {}
}

function appSettingsRowToCustomization(row) {
  if (!row) return {};
  return {
    name: row.nombre_visible || '',
    accent: row.color_principal || '',
    logoData: row.logo_data || ''
  };
}

async function loadCustomizationFromStore(showMsg) {
  var local = getCustomization();
  if (!USE_SUPABASE) {
    applyAppCustomization(local);
    return local;
  }
  try {
    var db = initSupabase();
    var result = await db.from(SUPABASE_APP_SETTINGS_TABLE).select('*').maybeSingle();
    if (result.error) throw result.error;
    var c = appSettingsRowToCustomization(result.data);
    if (c && (c.name || c.accent || c.logoData)) {
      saveCustomizationLocal(c);
      applyAppCustomization(c);
      return c;
    }
    applyAppCustomization(local);
    return local;
  } catch(ex) {
    console.warn('No se pudo cargar personalización Supabase', ex);
    applyAppCustomization(local);
    if (showMsg && typeof showToast === 'function') showToast('Usando personalización local. Revisa SQL app_settings.', 'error');
    return local;
  }
}

async function saveCustomizationToStore(c) {
  saveCustomizationLocal(c);
  if (!USE_SUPABASE) return c;
  var db = initSupabase();
  var userRes = await db.auth.getUser();
  var ownerId = userRes && userRes.data && userRes.data.user ? userRes.data.user.id : null;
  if (!ownerId) throw new Error('No se pudo identificar el usuario.');
  var payload = {
    owner_id: ownerId,
    nombre_visible: c.name || 'M17LIV3 Gestión Clientes',
    color_principal: c.accent || '#00e5ff',
    logo_data: c.logoData || '',
    updated_at: new Date().toISOString()
  };
  var result = await db.from(SUPABASE_APP_SETTINGS_TABLE).upsert(payload, { onConflict: 'owner_id' }).select('*').single();
  if (result.error) throw result.error;
  var saved = appSettingsRowToCustomization(result.data);
  saveCustomizationLocal(saved);
  return saved;
}

async function deleteCustomizationFromStore() {
  try { localStorage.removeItem(CUSTOMIZATION_KEY); } catch(e) {}
  if (!USE_SUPABASE) return true;
  var db = initSupabase();
  var result = await db.from(SUPABASE_APP_SETTINGS_TABLE).delete().neq('owner_id', '00000000-0000-0000-0000-000000000000');
  if (result.error) throw result.error;
  return true;
}

function setLogoSrc(src) {
  if (!src) src = 'assets/logo.png';
  ['#loginBox img', '#mfaBox img', '.topbar img', '#loadingLogo', '#customLogoPreview'].forEach(function(sel){
    var el = document.querySelector(sel);
    if (el) el.src = src;
  });
}

var APP_THEME_KEY = 'm17_app_theme';

function getAppTheme() {
  try { return localStorage.getItem(APP_THEME_KEY) === 'light' ? 'light' : 'dark'; }
  catch (e) { return 'dark'; }
}

function applyAppTheme(theme, persist) {
  theme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', theme);
  if (persist !== false) {
    try { localStorage.setItem(APP_THEME_KEY, theme); } catch (e) {}
  }

  var isLight = theme === 'light';
  var btn = document.getElementById('themeToggleBtn');
  var icon = document.getElementById('themeToggleIcon');
  var label = isLight ? 'Activar modo noche' : 'Activar modo día';
  if (icon) icon.textContent = isLight ? '🌙' : '☀️';
  if (btn) {
    btn.setAttribute('title', label);
    btn.setAttribute('aria-label', label);
    btn.setAttribute('aria-pressed', isLight ? 'true' : 'false');
  }

  var metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', isLight ? '#edf5fa' : '#030812');
}

function toggleAppTheme() {
  var nextTheme = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  applyAppTheme(nextTheme, true);
  if (typeof showToast === 'function') showToast(nextTheme === 'light' ? 'Modo día activado' : 'Modo noche activado');
}

function applyAppCustomization(custom) {
  var c = custom || getCustomization();
  var name = c.name || 'M17LIV3 Gestión Clientes';
  var accent = c.accent || '#00e5ff';
  var logo = c.logoData || 'assets/logo.png';

  document.title = name;
  var top = document.querySelector('.topbar-title');
  if (top) top.textContent = name;
  var loadingTitle = document.getElementById('loadingTitle');
  if (loadingTitle) loadingTitle.textContent = name.split(' ')[0] || 'M17LIV3';

  document.documentElement.style.setProperty('--cyan', accent);
  var metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', accent);

  setLogoSrc(logo);
  applyAppTheme(getAppTheme(), false);
}

async function openCustomization() {
  closeSheet('menuSheet','menuOverlay');
  var c = await loadCustomizationFromStore(false);
  var nameEl = document.getElementById('customAppName');
  var accentEl = document.getElementById('customAccent');
  var status = document.getElementById('customLogoStatus');
  if (nameEl) nameEl.value = c.name || 'M17LIV3 Gestión Clientes';
  if (accentEl) accentEl.value = c.accent || '#00e5ff';
  if (status) status.textContent = c.logoData ? 'Logo personalizado sincronizado' : 'Logo original';
  setLogoSrc(c.logoData || 'assets/logo.png');
  openSheet('customSheet','customOverlay');
}

function handleCustomLogoFile(event) {
  var file = event && event.target && event.target.files ? event.target.files[0] : null;
  if (!file) return;
  if (!file.type || file.type.indexOf('image/') !== 0) {
    showToast('Elige una imagen válida', 'error');
    return;
  }
  if (file.size > 350000) {
    showToast('Logo demasiado grande. Mejor usa una imagen ligera.', 'error');
    return;
  }
  var reader = new FileReader();
  reader.onload = function(e){
    var data = e.target.result;
    var c = getCustomization();
    c.logoData = data;
    saveCustomizationLocal(c);
    setLogoSrc(data);
    var status = document.getElementById('customLogoStatus');
    if (status) status.textContent = 'Nuevo logo preparado. Pulsa Guardar para sincronizar.';
    showToast('Logo preparado');
  };
  reader.readAsDataURL(file);
}

async function saveCustomization() {
  var c = getCustomization();
  var nameEl = document.getElementById('customAppName');
  var accentEl = document.getElementById('customAccent');
  c.name = nameEl && nameEl.value ? nameEl.value.trim() : 'M17LIV3 Gestión Clientes';
  c.accent = accentEl && accentEl.value ? accentEl.value : '#00e5ff';
  try {
    showElegantLoading('Guardando personalización...');
    var saved = await saveCustomizationToStore(c);
    applyAppCustomization(saved);
    showToast(USE_SUPABASE ? 'Personalización sincronizada' : 'Personalización guardada');
    closeSheet('customSheet','customOverlay');
  } catch(ex) {
    saveCustomizationLocal(c);
    applyAppCustomization(c);
    showToast('Guardado local. Ejecuta el SQL app_settings para sincronizar.', 'error');
  } finally {
    hideElegantLoading();
  }
}

function resetCustomization() {
  showPrettyConfirm({
    title: 'Restaurar diseño original',
    message: 'Se quitará el nombre, color y logo personalizados en tus dispositivos.',
    confirmText: 'Restaurar',
    danger: false,
    onConfirm: async function(){
      try {
        showElegantLoading('Restaurando diseño...');
        await deleteCustomizationFromStore();
        applyAppCustomization({});
        var input = document.getElementById('customLogoFile');
        if (input) input.value = '';
        showToast('Diseño original restaurado');
        closeSheet('customSheet','customOverlay');
      } finally {
        hideElegantLoading();
      }
    }
  });
}

// ========== FIN DISEÑO APP ==========

function setAuthenticationScreenLocked(locked) {
  try {
    document.body.classList.toggle('auth-locked', !!locked);
    if (locked) {
      if (typeof closeAllNavigationPanels === 'function') closeAllNavigationPanels();
      Array.prototype.slice.call(document.querySelectorAll('.sheet')).forEach(function(sheet){
        sheet.classList.remove('open');
        sheet.style.display = '';
      });
      Array.prototype.slice.call(document.querySelectorAll('.sheet-overlay')).forEach(function(overlay){
        overlay.classList.remove('active');
        overlay.style.display = 'none';
      });
    }
  } catch(e) {}
}

function showAppAfterLogin() {
  setAuthenticationScreenLocked(false);
  var lp = document.getElementById('loginPage');
  var ap = document.getElementById('appPage');
  lp.style.display = 'none';
  ap.classList.add('active');
  ap.style.display = 'flex';
  ap.style.flexDirection = 'column';
  ap.style.height = '100vh';
  applyAppCustomization();
  setBottomNavActive('home');
  renderCards();
  updateStats();
  updateBackupReminder();
  renderTagFilterBar();
  updateHomeMiniPanel();
}


function setMfaVisible(visible) {
  if (visible) setAuthenticationScreenLocked(true);
  var mp = document.getElementById('mfaPage');
  var lp = document.getElementById('loginPage');
  var ap = document.getElementById('appPage');
  if (mp) mp.style.display = visible ? 'flex' : 'none';
  if (visible) {
    if (lp) lp.style.display = 'none';
    if (ap) { ap.classList.remove('active'); ap.style.display = 'none'; }
    setTimeout(function(){ var input = document.getElementById('mfaCode'); if (input) input.focus(); }, 80);
  }
}

function setMfaError(message) {
  var err = document.getElementById('mfaErr');
  if (!err) return;
  if (!message) {
    err.style.display = 'none';
    err.textContent = '';
  } else {
    err.textContent = message;
    err.style.display = 'block';
  }
}

function normalizeMfaCode(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 6);
}

function setMfaCodeValue(value) {
  var input = document.getElementById('mfaCode');
  if (!input) return '';
  var code = normalizeMfaCode(value);
  input.value = code;
  return code;
}

function normalizeMfaQr(qr) {
  qr = String(qr || '');
  if (!qr) return '';
  if (qr.indexOf('<svg') === 0) return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(qr);
  return qr;
}

function getVerifiedTotpFactors(factorsData) {
  factorsData = factorsData || {};
  var list = [];
  if (Array.isArray(factorsData.totp)) list = factorsData.totp;
  else if (Array.isArray(factorsData.all)) list = factorsData.all.filter(function(f){ return (f.factor_type || f.type) === 'totp'; });
  return list.filter(function(f){ return !f.status || f.status === 'verified'; });
}

async function completeSupabaseLogin(fromSavedSession) {
  try {
    var db = initSupabase();
    var userEmail = '';
    if (db && db.auth && db.auth.getUser) {
      var userRes = await db.auth.getUser();
      userEmail = userRes && userRes.data && userRes.data.user && userRes.data.user.email ? userRes.data.user.email : '';
    }
    setRememberDevice(rememberDeviceWanted(), userEmail);
  } catch(e) {}

  showElegantLoading('Cargando panel...');
  try {
    await loadCustomizationFromStore(false);
    await loadClientsFromStore();
    await Promise.all([loadPanelLinksFromStore(false), loadAppsCatalogFromStore(false)]);
    await loadRenewals(false);
    try { if (typeof loadFinanceMovements === 'function') await loadFinanceMovements(false); } catch(e) { console.warn('No se pudo cargar finanzas para inicio', e); }
    setMfaVisible(false);
    clearLoginLoading();
    showAppAfterLogin();
    // Acceso correcto: sin aviso emergente para mantener la pantalla despejada.
  } finally {
    hideElegantLoading();
  }
}

async function handleMfaAfterPasswordLogin() {
  var db = initSupabase();
  if (!db.auth || !db.auth.mfa) {
    await completeSupabaseLogin();
    return;
  }
  var aal = await db.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal.error) throw aal.error;

  if (aal.data && aal.data.currentLevel === 'aal2') {
    await completeSupabaseLogin();
    return;
  }

  if (aal.data && aal.data.nextLevel === 'aal2' && aal.data.currentLevel !== 'aal2') {
    await startMfaChallengeScreen();
    return;
  }

  if (MFA_FORCE_SETUP) {
    await startMfaEnrollmentScreen();
    return;
  }

  await completeSupabaseLogin();
}

async function startMfaChallengeScreen() {
  var db = initSupabase();
  var factors = await db.auth.mfa.listFactors();
  if (factors.error) throw factors.error;
  var totps = getVerifiedTotpFactors(factors.data);
  if (!totps.length) {
    await startMfaEnrollmentScreen();
    return;
  }
  mfaMode = 'challenge';
  mfaFactorId = totps[0].id;
  mfaFactorName = totps[0].friendly_name || totps[0].friendlyName || 'Google Authenticator';
  mfaEnrollmentData = null;
  var title = document.getElementById('mfaTitle');
  var sub = document.getElementById('mfaSubtitle');
  var setup = document.getElementById('mfaSetupBox');
  var btn = document.getElementById('mfaVerifyBtn');
  if (title) title.textContent = 'Codigo Google Authenticator';
  if (sub) sub.textContent = 'Pega o escribe el codigo de 6 digitos para entrar en la app.';
  if (setup) setup.style.display = 'none';
  if (btn) btn.textContent = 'Verificar y entrar';
  var loginCb = document.getElementById('rememberDeviceLogin');
  var mfaCb = document.getElementById('rememberDeviceMfa');
  if (loginCb && mfaCb) mfaCb.checked = loginCb.checked;
  setMfaError('');
  setMfaCodeValue('');
  setMfaVisible(true);
}

async function startMfaEnrollmentScreen() {
  var db = initSupabase();
  var res = await db.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'M17LIV3 Panel' });
  if (res.error) throw res.error;
  mfaMode = 'enroll';
  mfaFactorId = res.data.id;
  mfaFactorName = res.data.friendly_name || 'M17LIV3 Panel';
  mfaEnrollmentData = res.data;
  var title = document.getElementById('mfaTitle');
  var sub = document.getElementById('mfaSubtitle');
  var setup = document.getElementById('mfaSetupBox');
  var qr = document.getElementById('mfaQrImg');
  var secret = document.getElementById('mfaSecretText');
  var btn = document.getElementById('mfaVerifyBtn');
  if (title) title.textContent = 'Configurar Google Authenticator';
  if (sub) sub.textContent = 'Escanea el QR y despues pega el codigo de 6 digitos para activar la doble verificacion.';
  if (setup) setup.style.display = 'block';
  if (qr) qr.src = normalizeMfaQr(res.data.totp && res.data.totp.qr_code);
  if (secret) secret.textContent = (res.data.totp && res.data.totp.secret) ? res.data.totp.secret : '';
  if (btn) btn.textContent = 'Activar y entrar';
  var loginCb = document.getElementById('rememberDeviceLogin');
  var mfaCb = document.getElementById('rememberDeviceMfa');
  if (loginCb && mfaCb) mfaCb.checked = loginCb.checked;
  setMfaError('');
  setMfaCodeValue('');
  setMfaVisible(true);
}

async function submitMfaCode() {
  var db = initSupabase();
  var btn = document.getElementById('mfaVerifyBtn');
  var code = setMfaCodeValue(document.getElementById('mfaCode') ? document.getElementById('mfaCode').value : '');
  try {
    setMfaError('');
    if (code.length !== 6) throw new Error('Introduce un codigo de 6 digitos.');
    if (!mfaFactorId) throw new Error('No se ha encontrado el factor de autenticacion. Vuelve a iniciar sesion.');
    if (btn) { btn.disabled = true; btn.textContent = 'Verificando...'; }
    var challenge = await db.auth.mfa.challenge({ factorId: mfaFactorId });
    if (challenge.error) throw challenge.error;
    var verify = await db.auth.mfa.verify({ factorId: mfaFactorId, challengeId: challenge.data.id, code: code });
    if (verify.error) throw verify.error;
    await completeSupabaseLogin();
  } catch (ex) {
    setMfaError(ex.message || 'Codigo incorrecto.');
    if (typeof showToast === 'function') showToast('Error MFA: ' + (ex.message || 'codigo incorrecto'), 'error');
  } finally {
    if (btn) btn.disabled = false;
    if (btn) btn.textContent = (mfaMode === 'enroll') ? 'Activar y entrar' : 'Verificar y entrar';
  }
}

async function pasteMfaCode() {
  try {
    setMfaError('');
    if (!navigator.clipboard || !navigator.clipboard.readText) throw new Error('El navegador no permite pegar automaticamente. Mantén pulsado y pega el codigo manualmente.');
    var text = await navigator.clipboard.readText();
    var code = setMfaCodeValue(text);
    if (!code) throw new Error('No he encontrado ningun codigo numerico en el portapapeles.');
    if (typeof showToast === 'function') showToast('Codigo pegado');
  } catch (ex) {
    setMfaError(ex.message || 'No se pudo pegar el codigo.');
  }
}

async function copyMfaSecret() {
  var secret = document.getElementById('mfaSecretText') ? document.getElementById('mfaSecretText').textContent : '';
  if (!secret) return;
  try {
    await navigator.clipboard.writeText(secret);
    if (typeof showToast === 'function') showToast('Secreto copiado');
  } catch(e) {
    alert(secret);
  }
}

async function cancelMfaLogin() {
  setAuthenticationScreenLocked(true);
  setRememberDevice(false);
  try { if (USE_SUPABASE && supabaseDb) await supabaseDb.auth.signOut(); } catch(e) {}
  setMfaVisible(false);
  var lp = document.getElementById('loginPage');
  var ap = document.getElementById('appPage');
  if (lp) lp.style.display = 'flex';
  if (ap) { ap.classList.remove('active'); ap.style.display = 'none'; }
  mfaMode = '';
  mfaFactorId = '';
  mfaEnrollmentData = null;
}

async function openMfaSecurity() {
  closeSheet('menuSheet','menuOverlay');
  openSheet('mfaSecuritySheet','mfaSecurityOverlay');
  await renderMfaSecurityList();
}

async function renderMfaSecurityList() {
  var box = document.getElementById('mfaSecurityList');
  if (!box) return;
  box.innerHTML = '<div class="empty" style="padding:18px 10px">Cargando autenticadores...</div>';
  try {
    var db = initSupabase();
    var factors = await db.auth.mfa.listFactors();
    if (factors.error) throw factors.error;
    var totps = getVerifiedTotpFactors(factors.data);
    if (!totps.length) {
      box.innerHTML = '<div class="empty" style="padding:18px 10px">No hay autenticadores verificados.</div>';
      return;
    }
    box.innerHTML = totps.map(function(f, i){
      var name = f.friendly_name || f.friendlyName || ('Autenticador ' + (i+1));
      var created = f.created_at ? formatDate(f.created_at.slice(0,10)) : '';
      return '<div class="mfaFactorItem"><strong>&#128274; '+escapeHtml(name)+'</strong><span>Estado: verificado'+(created ? ' · Creado: '+created : '')+'</span></div>';
    }).join('');
  } catch(ex) {
    box.innerHTML = '<div class="formError" style="display:block">'+escapeHtml(ex.message || 'No se pudo cargar la seguridad MFA')+'</div>';
  }
}

async function startMfaEnrollmentFromSettings() {
  closeSheet('mfaSecuritySheet','mfaSecurityOverlay');
  await startMfaEnrollmentScreen();
}


async function sha256Text(text) {
  if (!window.crypto || !window.crypto.subtle) {
    throw new Error('El navegador no permite comprobar la clave en este contexto. Usa HTTPS o localhost.');
  }
  var data = new TextEncoder().encode(text);
  var hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.prototype.map.call(new Uint8Array(hashBuffer), function(b) {
    return b.toString(16).padStart(2, '0');
  }).join('');
}

async function doLogin() {
  var btn = document.querySelector('#loginBox .btnMain');
  var err = document.getElementById('loginErr');
  try {
    var u = document.getElementById('lUser').value.trim();
    var p = document.getElementById('lPass').value;
    if (err) err.style.display = 'none';
    if (btn) { btn.disabled = true; btn.textContent = 'Entrando...'; }

    if (USE_SUPABASE) {
      setRememberDevice(rememberDeviceWanted(), u);
      var db = initSupabase();
      var res = await db.auth.signInWithPassword({ email: u, password: p });
      if (res.error) throw res.error;
      if (MFA_ENABLED) {
        await handleMfaAfterPasswordLogin();
      } else {
        await completeSupabaseLogin();
      }
      return;
    }

    var okPass = ADMIN_PASS_HASH && (await sha256Text(p)) === ADMIN_PASS_HASH;
    if (u === ADMIN_USER && okPass) {
      await Promise.all([loadPanelLinksFromStore(false), loadAppsCatalogFromStore(false)]);
      showAppAfterLogin();
    } else {
      if(err) err.style.display = 'block';
    }
  } catch(ex) {
    if (err) {
      err.textContent = USE_SUPABASE ? 'Email o contraseña incorrectos' : 'Usuario o contrasena incorrectos';
      err.style.display = 'block';
    }
    if (typeof showToast === 'function') showToast('Error login: ' + ex.message, 'error');
    else alert('Error login: ' + ex.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Entrar'; }
  }
}
document.addEventListener('DOMContentLoaded', function() {
  setAuthenticationScreenLocked(true);
  applyAppCustomization();
  syncRememberCheckboxes();
  setTimeout(function(){ tryRestoreSupabaseSession(); }, 350);
  var lp = document.getElementById('lPass');
  var lu = document.getElementById('lUser');
  if(lp) lp.addEventListener('keydown', function(e){ if(e.key==='Enter') doLogin(); });
  if(lu) lu.addEventListener('keydown', function(e){ if(e.key==='Enter') doLogin(); });
  var mc = document.getElementById('mfaCode');
  if(mc) {
    mc.addEventListener('input', function(){ setMfaCodeValue(mc.value); });
    mc.addEventListener('keydown', function(e){ if(e.key==='Enter') submitMfaCode(); });
  }
});
async function doLogout() {
  setAuthenticationScreenLocked(true);
  closeSheet('menuSheet','menuOverlay');
  setRememberDevice(false);
  if (USE_SUPABASE && supabaseDb) {
    try { await supabaseDb.auth.signOut(); } catch(e) {}
  }
  clients = [];
  ++panelCatalogRequest; ++appsCatalogRequest;
  panelCatalogReady = false; appsCatalogReady = false;
  panelLinks = [];
  APPS = DEFAULT_APPS.map(function(a){return Object.assign({},a);});
  var mp = document.getElementById('mfaPage');
  if (mp) mp.style.display = 'none';
  var ap = document.getElementById('appPage');
  var lp = document.getElementById('loginPage');
  if (ap) {
    ap.classList.remove('active');
    ap.style.display = 'none';
  }
  if (lp) lp.style.display = 'flex';
  document.getElementById('lUser').value = '';
  document.getElementById('lPass').value = '';
}

function saveData() { if (!USE_SUPABASE) localStorage.setItem('m17_clients', JSON.stringify(clients)); }
function genId() { return Date.now().toString(36) + Math.random().toString(36).slice(2); }

function getStatus(expiry) {
  if (!expiry) return 'unknown';
  var now = new Date(); now.setHours(0,0,0,0);
  var diff = Math.floor((new Date(expiry) - now) / 86400000);
  if (diff < 0) return 'exp';
  if (diff <= 15) return 'warn';
  return 'ok';
}
function getDaysLeft(expiry) {
  var now = new Date(); now.setHours(0,0,0,0);
  return Math.floor((new Date(expiry) - now) / 86400000);
}
function clientExpiryRemainingText(expiry) {
  if (!expiry) return 'sin fecha';
  var days = getDaysLeft(expiry);
  if (!Number.isFinite(days)) return '';
  if (days < 0) {
    var elapsed = Math.abs(days);
    return 'hace ' + elapsed + ' ' + (elapsed === 1 ? 'día' : 'días');
  }
  if (days === 0) return 'vence hoy';
  return 'quedan ' + days + ' ' + (days === 1 ? 'día' : 'días');
}
function statusBadge(expiry) {
  var s = getStatus(expiry);
  var diff = getDaysLeft(expiry);
  if (s === 'exp') return '<span class="badge badgeExp">Expirado</span>';
  if (s === 'warn') return '<span class="badge badgeWarn">'+diff+'d</span>';
  return '<span class="badge badgeOk">Activo</span>';
}

function isRenewalNoticeCurrent(c) {
  return !!(c && c.avisoRenovacionEnviado && c.avisoRenovacionExpiracion && c.expiry && c.avisoRenovacionExpiracion === c.expiry);
}

function clientHasRenewalNotice(c) {
  return !!(c && getStatus(c.expiry) === 'warn' && isRenewalNoticeCurrent(c));
}

function isRenewalReplyCurrent(c) {
  if (!c || !clientHasRenewalNotice(c)) return false;
  if (!c.avisoRenovacionContestado) return false;
  if (c.avisoRenovacionContestadoExpiracion && c.expiry && c.avisoRenovacionContestadoExpiracion !== c.expiry) return false;
  return true;
}

function clientHasAnsweredRenewalNotice(c) {
  return isRenewalReplyCurrent(c);
}

function clientHasUnansweredRenewalNotice(c) {
  return !!(clientHasRenewalNotice(c) && !isRenewalReplyCurrent(c));
}


function renewalResponseValue(c) {
  return String((c && c.avisoRenovacionRespuesta) || '').toLowerCase();
}
function renewalResponseLabel(c) {
  var r = renewalResponseValue(c);
  if (r === 'renueva') return '✓ Va a renovar';
  if (r === 'no_renueva') return '✕ No va a renovar';
  return 'Contestó';
}
function renewalResponseBadgeClass(c) {
  var r = renewalResponseValue(c);
  if (r === 'renueva') return 'badgeAnswered';
  if (r === 'no_renueva') return 'badgeNoRenew';
  return 'badgeAnswered';
}

function renewalReplyBadgeHtml(c) {
  if (!clientHasRenewalNotice(c)) return '';
  return isRenewalReplyCurrent(c)
    ? '<span class="badge '+renewalResponseBadgeClass(c)+'">'+esc(renewalResponseLabel(c))+'</span>'
    : '<span class="badge badgeNoAnswer">Sin contestar</span>';
}


function renewalFullTagsHtml(c) {
  var tags = [];
  if (!c) return '';
  if (isRenewalNoticeCurrent(c)) {
    tags.push('<span class="badge badgeAdvised">Avisado</span>');
    if (isRenewalReplyCurrent(c)) {
      tags.push('<span class="badge badgeAnswered">Contestado</span>');
      var r = renewalResponseValue(c);
      if (r === 'renueva') {
        tags.push('<span class="badge badgeWillRenew">Va a renovar</span>');
      } else if (r === 'no_renueva') {
        tags.push('<span class="badge badgeNoRenew">No va a renovar</span>');
      }
    } else {
      tags.push('<span class="badge badgeNoAnswer">No contestado</span>');
    }
  } else if (getStatus(c.expiry) === 'warn') {
    tags.push('<span class="badge badgeNoticePending">Pendiente aviso</span>');
  }
  return tags.join('');
}

function renewalNoticeHtml(c, mode) {
  if (!c || getStatus(c.expiry) !== 'warn') return '';
  var current = isRenewalNoticeCurrent(c);
  var answered = isRenewalReplyCurrent(c);
  var sentDate = c.avisoRenovacionFecha ? formatDate(String(c.avisoRenovacionFecha).split('T')[0]) : '';
  var replyDate = c.avisoRenovacionContestadoFecha ? formatDate(String(c.avisoRenovacionContestadoFecha).split('T')[0]) : '';
  var response = renewalResponseValue(c);
  var baseClass = current ? (answered ? ('renewNotice done answered ' + (response === 'no_renueva' ? 'noRenew' : 'willRenew')) : 'renewNotice done noanswer') : 'renewNotice pending';
  var label = current ? ('Avisado' + (sentDate ? ' · ' + sentDate : '')) : 'Pendiente de aviso';
  var replyLabel = current ? (answered ? (renewalResponseLabel(c) + (replyDate ? ' · ' + replyDate : '')) : 'El cliente aún no ha contestado') : 'Aviso de renovación 15 días';
  var actions = '';
  if (current) {
    if (answered) {
      actions = '<div class="noticeActions">' +
        (response !== 'renueva' ? '<button type="button" data-id="'+esc(c.id)+'" onclick="toggleRenewalReply(this.dataset.id, true, this, &quot;renueva&quot;)">Cambiar a renueva</button>' : '') +
        (response !== 'no_renueva' ? '<button type="button" data-id="'+esc(c.id)+'" onclick="toggleRenewalReply(this.dataset.id, true, this, &quot;no_renueva&quot;)">Cambiar a no renueva</button>' : '') +
        '<button type="button" data-id="'+esc(c.id)+'" onclick="toggleRenewalReply(this.dataset.id, false, this)">Marcar sin contestar</button>' +
        '<button type="button" data-id="'+esc(c.id)+'" onclick="toggleRenewalNotice(this.dataset.id, false, this)">Desmarcar aviso</button>' +
      '</div>';
    } else {
      actions = '<div class="noticeActions renewalResponseActions">' +
        '<button type="button" class="willRenewBtn" data-id="'+esc(c.id)+'" onclick="toggleRenewalReply(this.dataset.id, true, this, &quot;renueva&quot;)">Va a renovar</button>' +
        '<button type="button" class="noRenewBtn" data-id="'+esc(c.id)+'" onclick="toggleRenewalReply(this.dataset.id, true, this, &quot;no_renueva&quot;)">No va a renovar</button>' +
        '<button type="button" data-id="'+esc(c.id)+'" onclick="toggleRenewalNotice(this.dataset.id, false, this)">Desmarcar aviso</button>' +
      '</div>';
    }
  } else {
    actions = '<div class="noticeActions"><button type="button" data-id="'+esc(c.id)+'" onclick="toggleRenewalNotice(this.dataset.id, true, this)">Marcar avisado</button></div>';
  }
  return '<div class="'+baseClass+(mode==='view'?' view':'')+'"><div><strong>'+label+'</strong><span>'+replyLabel+'</span></div>'+actions+'</div>';
}

async function toggleRenewalNotice(id, value, btn) {
  var c = clients.find(function(x){ return x.id === id; });
  if (!c) return;
  var oldText = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }
  if (value) {
    c.avisoRenovacionEnviado = true;
    c.avisoRenovacionFecha = new Date().toISOString();
    c.avisoRenovacionExpiracion = c.expiry || null;
    c.avisoRenovacionContestado = false;
    c.avisoRenovacionContestadoFecha = null;
    c.avisoRenovacionContestadoExpiracion = null;
    c.avisoRenovacionRespuesta = null;
  } else {
    c.avisoRenovacionEnviado = false;
    c.avisoRenovacionFecha = null;
    c.avisoRenovacionExpiracion = null;
    c.avisoRenovacionContestado = false;
    c.avisoRenovacionContestadoFecha = null;
    c.avisoRenovacionContestadoExpiracion = null;
    c.avisoRenovacionRespuesta = null;
  }
  try {
    var saved = await saveClientToStore(c);
    var idx = clients.findIndex(function(x){ return x.id === id; });
    if (idx >= 0) clients[idx] = saved;
    saveData();
    renderCards();
    if (document.getElementById('viewSheet') && document.getElementById('viewSheet').classList.contains('open')) {
      viewClient(id);
    }
    if (typeof showToast === 'function') showToast(value ? 'Cliente marcado como avisado' : 'Aviso desmarcado');
  } catch(ex) {
    if (typeof showToast === 'function') showToast('Error al guardar aviso: ' + ex.message, 'error'); else alert('Error al guardar aviso: ' + ex.message);
    if (btn) { btn.disabled = false; btn.textContent = oldText; }
  }
}

async function toggleRenewalReply(id, value, btn, response) {
  var c = clients.find(function(x){ return x.id === id; });
  if (!c) return;
  if (!clientHasRenewalNotice(c)) {
    if (typeof showToast === 'function') showToast('Primero marca el aviso como enviado', 'error'); else alert('Primero marca el aviso como enviado');
    return;
  }
  var oldText = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }
  c.avisoRenovacionContestado = !!value;
  c.avisoRenovacionContestadoFecha = value ? new Date().toISOString() : null;
  c.avisoRenovacionContestadoExpiracion = value ? (c.expiry || null) : null;
  c.avisoRenovacionRespuesta = value ? (response || 'renueva') : null;
  try {
    var saved = await saveClientToStore(c);
    var idx = clients.findIndex(function(x){ return x.id === id; });
    if (idx >= 0) clients[idx] = saved;
    saveData();
    renderCards();
    if (document.getElementById('viewSheet') && document.getElementById('viewSheet').classList.contains('open')) {
      viewClient(id);
    }
    if (typeof showToast === 'function') showToast(value ? ('Respuesta guardada: ' + renewalResponseLabel(saved)) : 'Cliente marcado como sin contestar');
  } catch(ex) {
    if (typeof showToast === 'function') showToast('Error al guardar contestación: ' + ex.message, 'error'); else alert('Error al guardar contestación: ' + ex.message);
    if (btn) { btn.disabled = false; btn.textContent = oldText; }
  }
}

function formatDate(d) {
  if (!d) return '-';
  var p = d.split('-'); return p[2]+'/'+p[1]+'/'+p[0];
}

function clientExpirySortValue(c) {
  if (!c || !c.expiry) return Number.POSITIVE_INFINITY;
  var t = new Date(c.expiry).getTime();
  return isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

function sortClientsByExpiryAsc(list) {
  return (list || []).slice().sort(function(a, b) {
    var da = clientExpirySortValue(a);
    var db = clientExpirySortValue(b);
    if (da !== db) return da - db;
    return String(a.name || '').localeCompare(String(b.name || ''), 'es', { sensitivity: 'base' });
  });
}
function esc(s) {
  if (!s) return '';
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function avatarLetter(name) { return (name||'?')[0].toUpperCase(); }

function openSheet(id, ovl) {
  var overlay = document.getElementById(ovl);
  var sheet = document.getElementById(id);
  var token = ++sheetOpenToken;

  if (overlay) {
    if (overlay.dataset) overlay.dataset.closeToken = '';
    overlay.style.display = 'block';
    overlay.classList.add('active');
  }

  if (sheet) {
    sheet.setAttribute('aria-hidden', 'false');
    setTimeout(function(){
      // Evita que una ventana anterior vuelva a abrirse tras pulsar otra sección.
      if (token === sheetOpenToken && (!overlay || overlay.classList.contains('active'))) {
        sheet.classList.add('open');
      }
    }, 10);
  }
}
function closeSheet(id, ovl) {
  var overlay = document.getElementById(ovl);
  var sheet = document.getElementById(id);
  var closeToken = String(++sheetOpenToken);

  if (sheet) {
    sheet.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
    if (id === 'menuSheet') sheet.scrollTop = 0;
  }
  if (overlay && overlay.dataset) overlay.dataset.closeToken = closeToken;

  setTimeout(function(){
    if (overlay && (!overlay.dataset || overlay.dataset.closeToken === closeToken)) {
      overlay.classList.remove('active');
      overlay.style.display = 'none';
      if (overlay.dataset) overlay.dataset.closeToken = '';
    }
  }, 300);
}
function openMenu() { openSheet('menuSheet','menuOverlay'); }


// ========== BACKUP INTELIGENTE ==========
function getLastBackupAt() {
  try { return localStorage.getItem(BACKUP_LAST_KEY) || ''; } catch(e) { return ''; }
}

function setLastBackupNow() {
  try { localStorage.setItem(BACKUP_LAST_KEY, new Date().toISOString()); } catch(e) {}
  updateBackupReminder();
  updateBackupCenterText();
}

function daysSinceIso(iso) {
  if (!iso) return null;
  var d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  var now = new Date();
  d.setHours(0,0,0,0); now.setHours(0,0,0,0);
  return Math.floor((now - d) / 86400000);
}

function formatDateTimeEs(iso) {
  if (!iso) return '-';
  try {
    var d = new Date(iso);
    return d.toLocaleDateString('es-ES') + ' ' + d.toLocaleTimeString('es-ES', {hour:'2-digit', minute:'2-digit'});
  } catch(e) { return iso; }
}

function getBackupStatusText() {
  var last = getLastBackupAt();
  var days = daysSinceIso(last);
  if (days === null) return { due:true, text:'Todavia no hay ninguna copia registrada en este dispositivo.' };
  if (days >= BACKUP_REMINDER_DAYS) return { due:true, text:'Ultima copia hace ' + days + ' dias. Recomendado exportar backup.' };
  return { due:false, text:'Ultima copia: ' + formatDateTimeEs(last) + ' · Correcto.' };
}

function updateBackupReminder() {
  var box = document.getElementById('backupNotice');
  if (!box) return;
  var st = getBackupStatusText();
  if (!st.due) {
    box.style.display = 'none';
    return;
  }
  box.style.display = 'flex';
  var txt = document.getElementById('backupNoticeText');
  if (txt) txt.textContent = st.text;
}

function updateBackupCenterText() {
  var lastEl = document.getElementById('backupLastText');
  var statusEl = document.getElementById('backupStatusText');
  var st = getBackupStatusText();
  if (lastEl) lastEl.textContent = getLastBackupAt() ? formatDateTimeEs(getLastBackupAt()) : 'Sin copia registrada en este dispositivo';
  if (statusEl) {
    statusEl.textContent = st.due ? st.text : 'Backup al dia. Aun asi puedes exportar una copia cuando quieras.';
    statusEl.style.color = st.due ? 'var(--orange)' : 'var(--green)';
  }
}

function openBackupCenter() {
  closeSheet('menuSheet','menuOverlay');
  updateBackupCenterText();
  openSheet('backupSheet','backupOverlay');
}

function buildClientExportRows() {
  return clients.map(function(c){
    var svc = c.service === 'ESPANA' ? 'ESPAÑA' : c.service;
    var appsStr=(c.apps||[]).map(function(a){var s=a.name;if(a.customName) s+=' ('+a.customName+')';if(a.mac) s+=' MAC:'+a.mac;if(a.code) s+=' CODE:'+a.code;return s;}).join(' | ');
    return {'ID':c.id,'ID cliente':c.clientCode||'','Nombre':c.name,'Usuario':c.user,'Contrasena':c.pass,'Telefono':c.phone||'','Servicio':svc,'Conexiones':normalizeConnections(c.connections),'Expiracion':c.expiry,'Apps':appsStr,'Etiquetas':normalizeClientTags(c.tags).join(', '),'Notas':c.notes,'AvisoRenovacion':isRenewalNoticeCurrent(c)?'SI':'NO','FechaAviso':c.avisoRenovacionFecha?String(c.avisoRenovacionFecha).split('T')[0]:'','ContestadoAviso':clientHasAnsweredRenewalNotice(c)?'SI':'NO','FechaContestacion':c.avisoRenovacionContestadoFecha?String(c.avisoRenovacionContestadoFecha).split('T')[0]:'','Creado':c.createdAt?String(c.createdAt).split('T')[0]:''};
  });
}

function buildRenewalExportRows() {
  return (renewals || []).map(function(r){
    return {
      'ID': r.id || '',
      'ClienteID': r.clientId || '',
      'Cliente': renewalDisplayClientName(r),
      'Fecha anterior': r.previousExpiry || '',
      'Fecha nueva': r.newExpiry || '',
      'Meses': r.months || 0,
      'Importe': Number(r.amount || 0),
      'Metodo pago': r.paymentMethod || '',
      'Estado pago': r.paymentStatus || 'pagado',
      'Fecha pago': r.paymentPaidAt ? String(r.paymentPaidAt).replace('T',' ').slice(0,16) : '',
      'Notas': r.notes || '',
      'Fecha registro': r.createdAt ? String(r.createdAt).replace('T',' ').slice(0,16) : ''
    };
  });
}

async function exportFullBackup() {
  try {
    if(!clients.length){ alert('No hay clientes para exportar.'); return; }
    await loadRenewals(false);
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(buildClientExportRows()), 'Clientes');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(buildRenewalExportRows()), 'Renovaciones');
    XLSX.writeFile(wb, 'M17LIV3_backup_completo_' + new Date().toISOString().split('T')[0] + '.xlsx');
    setLastBackupNow();
    if (typeof showToast === 'function') showToast('Backup completo exportado');
  } catch(ex) {
    if (typeof showToast === 'function') showToast('Error al exportar backup: ' + ex.message, 'error'); else alert('Error al exportar backup: ' + ex.message);
  }
}
// ========== FIN BACKUP INTELIGENTE ==========


// ========== CALENDARIO DE RENOVACIONES ==========
var renewalCalendarMode = 'week';

function renewalCalendarToday() {
  var d = new Date();
  d.setHours(0,0,0,0);
  return d;
}

function renewalCalendarDaysLeft(c) {
  return getDaysLeft(c && c.expiry);
}

function renewalCalendarModeLabel(mode) {
  var labels = {
    today: 'Hoy',
    tomorrow: 'Mañana',
    week: 'Esta semana',
    next: 'Próxima semana',
    month: 'Este mes',
    expired: 'Expirados',
    all: 'Todo'
  };
  return labels[mode] || labels.week;
}

function renewalCalendarClientMatches(c, mode) {
  var d = renewalCalendarDaysLeft(c);
  if (isNaN(d)) return false;
  if (mode === 'today') return d === 0;
  if (mode === 'tomorrow') return d === 1;
  if (mode === 'week') return d >= 0 && d <= 7;
  if (mode === 'next') return d >= 8 && d <= 14;
  if (mode === 'month') return d >= 0 && d <= 30;
  if (mode === 'expired') return d < 0;
  return d <= 60;
}

function renewalCalendarStats() {
  var list = clients || [];
  return {
    today: list.filter(function(c){ return renewalCalendarClientMatches(c, 'today'); }).length,
    tomorrow: list.filter(function(c){ return renewalCalendarClientMatches(c, 'tomorrow'); }).length,
    week: list.filter(function(c){ return renewalCalendarClientMatches(c, 'week'); }).length,
    month: list.filter(function(c){ return renewalCalendarClientMatches(c, 'month'); }).length
  };
}

function renewalCalendarTitleForClient(c) {
  var d = renewalCalendarDaysLeft(c);
  if (d < 0) return 'Expirado hace ' + Math.abs(d) + ' día(s)';
  if (d === 0) return 'Caduca hoy';
  if (d === 1) return 'Caduca mañana';
  return 'Caduca en ' + d + ' día(s)';
}

function renewalCalendarDateGroup(c) {
  var d = renewalCalendarDaysLeft(c);
  if (d < 0) return 'Expirados';
  if (d === 0) return 'Hoy';
  if (d === 1) return 'Mañana';
  if (d <= 7) return 'Esta semana';
  if (d <= 14) return 'Próxima semana';
  if (d <= 30) return 'Este mes';
  return 'Más adelante';
}

function renewalCalendarItemHtml(c) {
  var svcLabel = c.service === 'ESPANA' ? 'ESPAÑA' : (c.service || '-');
  var pending = getPendingPaymentRenewalForClient(c.id);
  var mainApp = getClientMainApp(c) || c.user || '-';
  return '<div class="renewalCalendarItem '+esc(getStatus(c.expiry))+'">' +
    '<div class="renewalCalendarDate">' +
      '<strong>'+esc(String(formatDate(c.expiry)).slice(0,5))+'</strong>' +
      '<span>'+esc(renewalCalendarTitleForClient(c))+'</span>' +
    '</div>' +
    '<div class="renewalCalendarInfo">' +
      '<strong>'+esc(c.name || 'Cliente')+'</strong>' +
      '<span>'+esc(mainApp)+'</span>' +
      '<div class="renewalCalendarBadges">' +
        '<span class="badge '+(c.service==='TODO'?'badgeTodo':'badgeEs')+'">'+esc(svcLabel)+'</span>' +
        statusBadge(c.expiry) +
        (clientHasRenewalNotice(c) ? '<span class="badge badgeAdvised">Avisado</span>' : '') +
        renewalReplyBadgeHtml(c) +
        (pending ? '<span class="badge badgePayPending">Pago pendiente</span>' : '') +
      '</div>' +
    '</div>' +
    '<div class="renewalCalendarActions">' +
      '<button data-id="'+esc(c.id)+'" onclick="renewalCalendarOpenClient(this.dataset.id)">Ver</button>' +
      '<button class="primary" data-id="'+esc(c.id)+'" onclick="renewalCalendarRenew(this.dataset.id)">Renovar</button>' +
      '<button data-id="'+esc(c.id)+'" onclick="renewalCalendarMessages(this.dataset.id)">Msg</button>' +
    '</div>' +
  '</div>';
}

function renderRenewalCalendar() {
  var box = document.getElementById('renewalCalendarContent');
  if (!box) return;
  var stats = renewalCalendarStats();
  var t = document.getElementById('renewCalToday');
  var tm = document.getElementById('renewCalTomorrow');
  var w = document.getElementById('renewCalWeek');
  var m = document.getElementById('renewCalMonth');
  if (t) t.textContent = stats.today;
  if (tm) tm.textContent = stats.tomorrow;
  if (w) w.textContent = stats.week;
  if (m) m.textContent = stats.month;

  document.querySelectorAll('[data-renewal-cal-mode]').forEach(function(btn){
    btn.classList.toggle('active', btn.getAttribute('data-renewal-cal-mode') === renewalCalendarMode);
  });

  var list = sortClientsByExpiryAsc((clients || []).filter(function(c){
    return renewalCalendarClientMatches(c, renewalCalendarMode);
  }));

  if (!list.length) {
    box.innerHTML = '<div class="renewalCalendarEmpty"><div class="ico">&#128197;</div><strong>No hay renovaciones en "'+esc(renewalCalendarModeLabel(renewalCalendarMode))+'"</strong><span>Prueba con otro rango del calendario.</span></div>';
    return;
  }

  var groups = {};
  list.forEach(function(c){
    var g = renewalCalendarDateGroup(c);
    if (!groups[g]) groups[g] = [];
    groups[g].push(c);
  });
  var order = ['Expirados','Hoy','Mañana','Esta semana','Próxima semana','Este mes','Más adelante'];
  box.innerHTML = order.filter(function(g){ return groups[g] && groups[g].length; }).map(function(g){
    return '<div class="renewalCalendarGroup">' +
      '<div class="renewalCalendarGroupTitle"><span>'+esc(g)+'</span><strong>'+groups[g].length+'</strong></div>' +
      groups[g].map(renewalCalendarItemHtml).join('') +
    '</div>';
  }).join('');
}

function setRenewalCalendarMode(mode) {
  renewalCalendarMode = mode || 'week';
  renderRenewalCalendar();
}

async function openRenewalCalendar() {
  closeSheet('menuSheet','menuOverlay');
  openSheet('renewalCalendarSheet','renewalCalendarOverlay');
  if (!renewals || !renewals.length) {
    try { await loadRenewals(false); } catch(e) {}
  }
  renderRenewalCalendar();
}

function renewalCalendarOpenClient(id) {
  closeSheet('renewalCalendarSheet','renewalCalendarOverlay');
  setTimeout(function(){ viewClient(id); }, 260);
}

function renewalCalendarRenew(id) {
  closeSheet('renewalCalendarSheet','renewalCalendarOverlay');
  setTimeout(function(){ openRenew(id); }, 260);
}

function renewalCalendarMessages(id) {
  closeSheet('renewalCalendarSheet','renewalCalendarOverlay');
  setTimeout(function(){ openClientMessages(id); }, 260);
}
// ========== FIN CALENDARIO DE RENOVACIONES ==========

// ========== RENOVACIONES E INGRESOS ==========
function parseEuroAmount(value) {
  if (value === null || value === undefined) return 0;
  var s = String(value).trim();
  if (!s) return 0;
  s = s.replace(/\s/g, '').replace(',', '.');
  s = s.replace(/[^0-9.\-]/g, '');
  var n = Number(s);
  if (!isFinite(n) || n < 0) return NaN;
  return Math.round(n * 100) / 100;
}

function renewalRowToItem(row) {
  return {
    id: row.id || '',
    clientId: row.cliente_id || '',
    clientName: row.cliente_nombre || '',
    previousExpiry: row.fecha_anterior || '',
    newExpiry: row.fecha_nueva || '',
    months: row.meses || 0,
    amount: Number(row.importe || 0),
    paymentMethod: row.metodo_pago || '',
    paymentStatus: row.estado_pago || 'pagado',
    paymentPaidAt: row.fecha_pago || '',
    notes: row.notas || '',
    createdAt: row.created_at || ''
  };
}

function currentClientById(clientId) {
  clientId = String(clientId || '');
  if (!clientId) return null;
  return (clients || []).find(function(c){ return String(c.id || '') === clientId; }) || null;
}

function renewalDisplayClientName(r) {
  var c = currentClientById(r && r.clientId);
  return (c && c.name) ? c.name : ((r && r.clientName) || 'Cliente');
}

function renewalDisplayConcept(r) {
  return 'Renovación · ' + renewalDisplayClientName(r);
}

function syncRenewalClientNameLocal(clientId, newName) {
  clientId = String(clientId || '');
  newName = String(newName || '').trim();
  if (!clientId || !newName) return 0;
  var count = 0;
  (renewals || []).forEach(function(r){
    if (String(r.clientId || '') === clientId && r.clientName !== newName) {
      r.clientName = newName;
      count++;
    }
  });
  if (count && !USE_SUPABASE) {
    try { localStorage.setItem('m17_renewals', JSON.stringify(renewals)); } catch(e) {}
  }
  return count;
}

async function syncRenewalClientNameForClient(clientId, newName) {
  clientId = String(clientId || '');
  newName = String(newName || '').trim();
  if (!clientId || !newName) return 0;

  syncRenewalClientNameLocal(clientId, newName);

  if (USE_SUPABASE) {
    var db = initSupabase();
    var result = await db.from(SUPABASE_RENEWALS_TABLE)
      .update({ cliente_nombre: newName })
      .eq('cliente_id', clientId);
    if (result.error) throw result.error;
  }

  try { renderPaymentsDashboard(); } catch(e) {}
  try { if (typeof renderFinanceBalance === 'function') renderFinanceBalance(); } catch(e) {}
  try { if (typeof updateHomeMiniPanel === 'function') updateHomeMiniPanel(); } catch(e) {}
  return true;
}

async function loadRenewals(showMsg) {
  try {
    if (!USE_SUPABASE) {
      try { renewals = JSON.parse(localStorage.getItem('m17_renewals') || '[]'); } catch(e) { renewals = []; }
      renderPaymentsDashboard();
      return renewals;
    }
    var db = initSupabase();
    var allRows = [];
    var pageSize = 500;
    var from = 0;
    while (true) {
      var result = await db.from(SUPABASE_RENEWALS_TABLE)
        .select('*')
        .order('created_at', { ascending: false })
        .range(from, from + pageSize - 1);
      if (result.error) throw result.error;
      var pageRows = result.data || [];
      allRows = allRows.concat(pageRows);
      if (pageRows.length < pageSize) break;
      from += pageSize;
    }
    renewals = allRows.map(renewalRowToItem);
    renderPaymentsDashboard();
    if (showMsg && typeof showToast === 'function') showToast('Ingresos actualizados');
    return renewals;
  } catch(ex) {
    console.error(ex);
    var box = document.getElementById('paymentsHistory');
    if (box) box.innerHTML = '<div class="emptyMini" style="color:var(--orange)">No se han podido cargar las renovaciones. Revisa que hayas ejecutado el SQL de la tabla renovaciones.</div>';
    if (showMsg && typeof showToast === 'function') showToast('Error al cargar ingresos: ' + ex.message, 'error');
    return [];
  }
}

async function saveRenewalToStore(item) {
  if (!USE_SUPABASE) {
    item.id = genId();
    item.createdAt = new Date().toISOString();
    item.paymentStatus = item.paymentStatus || 'pagado';
    item.paymentPaidAt = item.paymentStatus === 'pagado' ? (item.paymentPaidAt || new Date().toISOString()) : '';
    renewals.unshift(item);
    localStorage.setItem('m17_renewals', JSON.stringify(renewals));
    return item;
  }
  var db = initSupabase();
  var payload = {
    cliente_id: item.clientId || null,
    cliente_nombre: item.clientName || '',
    fecha_anterior: item.previousExpiry || null,
    fecha_nueva: item.newExpiry || null,
    meses: item.months || 0,
    importe: Number(item.amount || 0),
    metodo_pago: item.paymentMethod || '',
    estado_pago: item.paymentStatus || 'pagado',
    fecha_pago: (item.paymentStatus || 'pagado') === 'pagado' ? (item.paymentPaidAt || new Date().toISOString()) : null,
    notas: item.notes || ''
  };
  var result = await db.from(SUPABASE_RENEWALS_TABLE).insert(payload).select('*').single();
  if (result.error) throw result.error;
  return renewalRowToItem(result.data);
}


function isPaymentPending(r) {
  return String((r && r.paymentStatus) || '').toLowerCase() === 'pendiente';
}
function isPaymentPaid(r) {
  return !isPaymentPending(r);
}
function getPendingPaymentRenewalForClient(clientId) {
  clientId = String(clientId || '');
  return (renewals || []).find(function(r){
    return String(r.clientId || '') === clientId && isPaymentPending(r);
  }) || null;
}
function clientHasPendingPayment(c) {
  return !!(c && getPendingPaymentRenewalForClient(c.id));
}
function pendingPaymentNoticeHtml(c, mode) {
  var r = getPendingPaymentRenewalForClient(c && c.id);
  if (!r) return '';
  var amount = Number(r.amount || 0);
  var amountTxt = amount > 0 ? (' · ' + euro(amount)) : '';
  var d = r.createdAt ? formatDateTimeEs(r.createdAt) : '';
  var info = (d ? d + ' · ' : '') + formatDate(r.previousExpiry) + ' → ' + formatDate(r.newExpiry);
  return '<div class="paymentNotice pendingPay'+(mode === 'view' ? ' view' : '')+'">' +
    '<div><strong>Pago pendiente'+amountTxt+'</strong><span>'+esc(info)+'</span></div>' +
    '<div class="paymentNoticeBtns">' +
      '<button type="button" data-renewal-id="'+esc(r.id)+'" onclick="openEditRenewal(this.dataset.renewalId)">Editar</button>' +
      '<button type="button" data-renewal-id="'+esc(r.id)+'" onclick="markRenewalAsPaid(this.dataset.renewalId, this)">Marcar pagado</button>' +
      '<button type="button" class="paymentDeleteBtn" data-renewal-id="'+esc(r.id)+'" onclick="deleteRenewalFromStore(this.dataset.renewalId, this)">Borrar</button>' +
    '</div>' +
  '</div>';
}
async function markRenewalAsPaid(renewalId, btn) {
  var r = (renewals || []).find(function(x){ return String(x.id) === String(renewalId); });
  if (!r) return;
  var oldText = btn ? btn.textContent : '';
  var amountInput = prompt('Importe cobrado para marcarlo como pagado:', r.amount ? String(r.amount).replace('.', ',') : '');
  if (amountInput === null) return;
  var amount = parseEuroAmount(amountInput);
  if (isNaN(amount)) { alert('Importe no valido. Ejemplo: 10 o 10,50'); return; }
  var method = prompt('Metodo de pago:', r.paymentMethod && r.paymentMethod !== 'Pendiente' ? r.paymentMethod : 'Bizum');
  if (method === null) return;
  try {
    if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }
    var paidAt = new Date().toISOString();
    if (USE_SUPABASE) {
      var db = initSupabase();
      var result = await db.from(SUPABASE_RENEWALS_TABLE).update({
        importe: Number(amount || 0),
        metodo_pago: method || 'Bizum',
        estado_pago: 'pagado',
        fecha_pago: paidAt
      }).eq('id', renewalId).select('*').maybeSingle();
      if (result.error) throw result.error;
      if (result.data) {
        var updated = renewalRowToItem(result.data);
        var ix = renewals.findIndex(function(x){ return String(x.id) === String(renewalId); });
        if (ix >= 0) renewals[ix] = updated;
      }
    } else {
      r.amount = Number(amount || 0);
      r.paymentMethod = method || 'Bizum';
      r.paymentStatus = 'pagado';
      r.paymentPaidAt = paidAt;
      localStorage.setItem('m17_renewals', JSON.stringify(renewals));
    }
    renderPaymentsDashboard();
    renderCards();
    if (typeof renderHomeStatusList === 'function' && document.getElementById('homeStatusListSheet') && document.getElementById('homeStatusListSheet').classList.contains('open')) renderHomeStatusList();
    updateStats();
    var sheet = document.getElementById('viewSheet');
    if (sheet && sheet.classList.contains('open') && r.clientId) viewClient(r.clientId);
    if (typeof showToast === 'function') showToast('Pago marcado como cobrado');
  } catch(ex) {
    if (typeof showToast === 'function') showToast('Error al marcar pago: ' + ex.message, 'error'); else alert('Error al marcar pago: ' + ex.message);
    if (btn) { btn.disabled = false; btn.textContent = oldText; }
  }
}


async function updateRenewalInStore(renewalId, patch) {
  patch = patch || {};
  var ix = (renewals || []).findIndex(function(x){ return String(x.id) === String(renewalId); });
  if (ix < 0) throw new Error('No se ha encontrado la renovacion.');
  var current = renewals[ix];
  var merged = Object.assign({}, current, patch || {});

  if (USE_SUPABASE) {
    var db = initSupabase();
    var payload = {};
    if ('clientId' in patch) payload.cliente_id = merged.clientId || null;
    if ('clientName' in patch) payload.cliente_nombre = merged.clientName || '';
    if ('previousExpiry' in patch) payload.fecha_anterior = merged.previousExpiry || null;
    if ('newExpiry' in patch) payload.fecha_nueva = merged.newExpiry || null;
    if ('months' in patch) payload.meses = Number(merged.months || 0);
    if ('amount' in patch) payload.importe = Number(merged.amount || 0);
    if ('paymentMethod' in patch) payload.metodo_pago = merged.paymentMethod || '';
    if ('paymentStatus' in patch) payload.estado_pago = merged.paymentStatus || 'pagado';
    if ('paymentPaidAt' in patch) payload.fecha_pago = merged.paymentPaidAt || null;
    if ('notes' in patch) payload.notas = merged.notes || '';

    var result = await db.from(SUPABASE_RENEWALS_TABLE).update(payload).eq('id', renewalId).select('*').maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) throw new Error('Supabase no devolvio la renovacion actualizada. Revisa permisos/RLS o pulsa actualizar y vuelve a entrar.');
    merged = renewalRowToItem(result.data);
  }

  renewals[ix] = merged;
  if (!USE_SUPABASE) localStorage.setItem('m17_renewals', JSON.stringify(renewals));
  return merged;
}

async function deleteRenewalFromStore(renewalId, btn) {
  var r = (renewals || []).find(function(x){ return String(x.id) === String(renewalId); });
  if (!r) { alert('No se ha encontrado este registro. Pulsa Recargar y vuelve a intentarlo.'); return; }

  var details = renewalDisplayClientName(r) + ' · ' + euro(r.amount) + ' · ' + (r.createdAt ? formatDateTimeEs(r.createdAt) : 'sin fecha');
  var ok = confirm('¿Borrar este ingreso / renovación del historial?\n\n' + details + '\n\nEsto quitará este importe de los totales y de los pendientes de pago.');
  if (!ok) return;

  var oldText = btn ? btn.textContent : '';
  try {
    if (btn) { btn.disabled = true; btn.textContent = 'Borrando...'; }

    if (USE_SUPABASE) {
      var db = initSupabase();
      var result = await db.from(SUPABASE_RENEWALS_TABLE).delete().eq('id', renewalId);
      if (result.error) throw result.error;
    }

    renewals = (renewals || []).filter(function(x){ return String(x.id) !== String(renewalId); });
    if (!USE_SUPABASE) localStorage.setItem('m17_renewals', JSON.stringify(renewals));

    renderPaymentsDashboard();
    renderCards();

    var viewSheet = document.getElementById('viewSheet');
    if (viewSheet && viewSheet.classList.contains('open') && r.clientId) viewClient(r.clientId);

    var editSheet = document.getElementById('editRenewalSheet');
    if (editSheet && editSheet.classList.contains('open')) closeSheet('editRenewalSheet','editRenewalOverlay');

    if (typeof showToast === 'function') showToast('Registro borrado del historial');
    else alert('Registro borrado del historial');
  } catch(ex) {
    var msg = ex && ex.message ? ex.message : 'No se pudo borrar el registro.';
    if (typeof showToast === 'function') showToast('Error al borrar: ' + msg, 'error');
    else alert('Error al borrar: ' + msg);
    if (btn) { btn.disabled = false; btn.textContent = oldText || 'Borrar'; }
  }
}



function deleteCurrentEditedRenewal(btn) {
  var idEl = document.getElementById('editRenewalId');
  var id = idEl ? idEl.value : '';
  if (!id) { alert('No se ha encontrado el registro para borrar.'); return; }
  deleteRenewalFromStore(id, btn);
}


function openEditRenewal(renewalId) {
  // Releer los ingresos antes de editar ayuda cuando vienes de otra pantalla o la PWA estaba en caché.
  var r = (renewals || []).find(function(x){ return String(x.id) === String(renewalId); });
  if (!r) { alert('No se ha encontrado esta renovacion. Pulsa Recargar en Ingresos / renovaciones y prueba otra vez.'); return; }

  var idEl = document.getElementById('editRenewalId');
  var cEl = document.getElementById('editRenewalClient');
  var prevEl = document.getElementById('editRenewalPrevious');
  var newEl = document.getElementById('editRenewalNew');
  var monthsEl = document.getElementById('editRenewalMonths');
  var amountEl = document.getElementById('editRenewalAmount');
  var methodEl = document.getElementById('editRenewalMethod');
  var statusEl = document.getElementById('editRenewalStatus');
  var notesEl = document.getElementById('editRenewalNotes');
  var errEl = document.getElementById('editRenewalError');

  if (!idEl || !amountEl || !statusEl) {
    alert('No se ha cargado bien la ventana de edicion. Pulsa el boton actualizar de la app y vuelve a intentarlo.');
    return;
  }

  idEl.value = r.id || '';
  if (cEl) cEl.textContent = 'Cliente: ' + renewalDisplayClientName(r) + ' · Registrado: ' + (r.createdAt ? formatDateTimeEs(r.createdAt) : '-');
  if (prevEl) prevEl.value = r.previousExpiry || '';
  if (newEl) newEl.value = r.newExpiry || '';
  if (monthsEl) monthsEl.value = r.months || 0;
  amountEl.value = (Number(r.amount || 0) ? String(r.amount).replace('.', ',') : '');
  amountEl.style.borderColor = '';
  if (methodEl) {
    var method = r.paymentMethod || (isPaymentPending(r) ? 'Pendiente' : 'Bizum');
    var exists = Array.prototype.some.call(methodEl.options, function(o){ return o.value === method; });
    methodEl.value = exists ? method : 'Otro';
  }
  statusEl.value = isPaymentPending(r) ? 'pendiente' : 'pagado';
  if (notesEl) notesEl.value = r.notes || '';
  if (errEl) { errEl.textContent = ''; errEl.style.display = 'none'; }

  // Mantener la ventana de ingresos debajo, pero subir la de edición por encima.
  openSheet('editRenewalSheet','editRenewalOverlay');
  setTimeout(function(){
    var sheet = document.getElementById('editRenewalSheet');
    var overlay = document.getElementById('editRenewalOverlay');
    if (overlay) { overlay.style.zIndex = '650'; overlay.style.display = 'block'; overlay.classList.add('active'); }
    if (sheet) { sheet.style.zIndex = '651'; sheet.classList.add('open'); }
    if (amountEl) amountEl.focus();
  }, 80);
}

async function saveEditedRenewal(btn) {
  var idEl = document.getElementById('editRenewalId');
  var id = idEl ? idEl.value : '';
  var r = (renewals || []).find(function(x){ return String(x.id) === String(id); });
  if (!r) { alert('No se ha encontrado esta renovacion. Pulsa Recargar y vuelve a intentarlo.'); return; }

  var errEl = document.getElementById('editRenewalError');
  var amountEl = document.getElementById('editRenewalAmount');
  var amount = parseEuroAmount(amountEl ? amountEl.value : '');
  if (isNaN(amount)) {
    if (errEl) { errEl.textContent = 'Importe no valido. Ejemplo: 10 o 10,50'; errEl.style.display = 'block'; }
    if (amountEl) { amountEl.style.borderColor = 'var(--red)'; amountEl.focus(); }
    return;
  }

  var statusEl = document.getElementById('editRenewalStatus');
  var methodEl = document.getElementById('editRenewalMethod');
  var status = statusEl ? (statusEl.value || 'pagado') : 'pagado';
  var method = methodEl ? (methodEl.value || '') : '';
  if (!method) method = status === 'pendiente' ? 'Pendiente' : 'Bizum';
  var paidAt = status === 'pagado' ? (r.paymentPaidAt || new Date().toISOString()) : '';

  var patch = {
    previousExpiry: (document.getElementById('editRenewalPrevious') || {}).value || '',
    newExpiry: (document.getElementById('editRenewalNew') || {}).value || '',
    months: parseInt(((document.getElementById('editRenewalMonths') || {}).value || '0'), 10) || 0,
    amount: amount,
    paymentMethod: method,
    paymentStatus: status,
    paymentPaidAt: paidAt,
    notes: ((document.getElementById('editRenewalNotes') || {}).value || '').trim()
  };

  var oldText = btn ? btn.textContent : '';
  try {
    if (errEl) { errEl.textContent = ''; errEl.style.display = 'none'; }
    if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }
    var updated = await updateRenewalInStore(id, patch);

    // Si el ingreso editado es el pago pendiente visible del cliente, refrescamos todo.
    await loadRenewals(false);
    closeSheet('editRenewalSheet','editRenewalOverlay');
    renderPaymentsDashboard();
    renderCards();

    var sheet = document.getElementById('viewSheet');
    if (sheet && sheet.classList.contains('open') && updated.clientId) viewClient(updated.clientId);
    if (typeof showToast === 'function') showToast('Ingreso actualizado correctamente');
    else alert('Ingreso actualizado correctamente');
  } catch(ex) {
    var msg = ex && ex.message ? ex.message : 'No se pudo guardar el ingreso.';
    if (errEl) { errEl.textContent = 'Error al guardar: ' + msg; errEl.style.display = 'block'; }
    else alert('Error al guardar: ' + msg);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = oldText || 'Guardar cambios'; }
  }
}

function clientRenewalsHtml(c) {
  var list = (renewals || []).filter(function(r){
    return String(r.clientId || '') === String(c && c.id || '');
  }).sort(function(a, b){
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });

  var sectionTitle = '<div class="premiumSectionTitle">Historial del cliente</div>';
  if (!list.length) {
    return '<div class="clientRenewalsBlock" style="padding-bottom:120px">' + sectionTitle +
      '<div class="emptyMini" style="display:block;margin:10px 0 0;padding:16px;border:1px solid rgba(0,229,255,.22);border-radius:14px;background:rgba(7,25,39,.72);color:#9eb4c8">Todavia no hay renovaciones registradas para este cliente.<br><small style="display:block;margin-top:6px">La proxima renovacion aparecera aqui automaticamente.</small></div>' +
    '</div>';
  }

  var actualRenewals = list.filter(function(r){ return Number(r.months || 0) > 0; });
  var totalPaid = list.reduce(function(total, r){ return total + (isPaymentPaid(r) ? Number(r.amount || 0) : 0); }, 0);
  var totalPending = list.reduce(function(total, r){ return total + (isPaymentPending(r) ? Number(r.amount || 0) : 0); }, 0);
  var lastRenewal = actualRenewals.length ? actualRenewals[0] : null;
  var lastRenewalText = lastRenewal && lastRenewal.createdAt
    ? formatDate(String(lastRenewal.createdAt).split('T')[0])
    : '-';

  return '<div class="clientRenewalsBlock" style="padding-bottom:120px">' +
    sectionTitle +
    '<div class="paymentsStatsGrid">' +
      '<div class="paymentsStat"><span>Renovaciones</span><strong>'+actualRenewals.length+'</strong></div>' +
      '<div class="paymentsStat"><span>Total pagado</span><strong>'+euro(totalPaid)+'</strong></div>' +
      '<div class="paymentsStat"><span>Pendiente</span><strong>'+euro(totalPending)+'</strong></div>' +
      '<div class="paymentsStat"><span>Ultima renovacion</span><strong>'+esc(lastRenewalText)+'</strong></div>' +
    '</div>' +
    list.map(function(r){
      var pending = isPaymentPending(r);
      var status = pending ? '<span class="paymentStatus pending">Pendiente de pago</span>' : '<span class="paymentStatus paid">Pagado</span>';
      var isRenewal = Number(r.months || 0) > 0;
      var renewalNumber = isRenewal ? (actualRenewals.length - actualRenewals.indexOf(r)) : 0;
      var recordTitle = isRenewal ? ('Renovacion #'+renewalNumber) : 'Alta inicial';
      var renewedAt = r.createdAt ? formatDateTimeEs(r.createdAt) : 'Fecha no registrada';
      var paymentLine = pending
        ? '<strong>Pago:</strong> pendiente'+(r.paymentMethod && r.paymentMethod !== 'Pendiente' ? ' · '+esc(r.paymentMethod) : '')
        : '<strong>Pagado:</strong> '+(r.paymentPaidAt ? esc(formatDateTimeEs(r.paymentPaidAt)) : 'fecha no registrada')+(r.paymentMethod ? ' · '+esc(r.paymentMethod) : '');
      var periodLine = isRenewal
        ? formatDate(r.previousExpiry)+' → '+formatDate(r.newExpiry)
        : 'Vencimiento inicial: '+formatDate(r.newExpiry);
      return '<div class="paymentItem '+(pending?'paymentItemPending':'')+'">' +
        '<div class="paymentItemTop"><div class="paymentName">'+esc(recordTitle)+'</div><div class="'+(pending?'paymentAmount pending':'paymentAmount')+'">'+euro(r.amount)+'</div></div>' +
        '<div class="paymentMeta">'+status+(isRenewal?' · '+esc(r.months || 0)+' mes(es)':'')+'</div>' +
        '<div class="paymentMeta"><strong>Renovado:</strong> '+esc(renewedAt)+'</div>' +
        '<div class="paymentMeta">'+paymentLine+'</div>' +
        '<div class="paymentMeta">'+periodLine+'</div>' +
        (r.notes ? '<div class="paymentMeta">Notas: '+esc(r.notes)+'</div>' : '') +
        '<div class="paymentActions">' +
          '<button class="paymentEditBtn" data-renewal-id="'+esc(r.id)+'" onclick="openEditRenewal(this.dataset.renewalId)">&#9998; Editar ingreso</button>' +
          (pending ? '<button data-renewal-id="'+esc(r.id)+'" onclick="markRenewalAsPaid(this.dataset.renewalId, this)">&#10003; Marcar pagado</button>' : '') +
          '<button class="paymentDeleteBtn" data-renewal-id="'+esc(r.id)+'" onclick="deleteRenewalFromStore(this.dataset.renewalId, this)">&#128465; Borrar</button>' +
        '</div>' +
      '</div>';
    }).join('') +
  '</div>';
}

function currentMonthKey(d) {
  return d.getFullYear() + '-' + pad2(d.getMonth()+1);
}

function euro(n) {
  n = Number(n || 0);
  try { return n.toLocaleString('es-ES', {minimumFractionDigits:2, maximumFractionDigits:2}) + ' €'; }
  catch(e) { return n.toFixed(2) + ' €'; }
}

function sumRenewals(filterFn) {
  return (renewals || []).filter(filterFn || function(){return true;}).reduce(function(acc, r){ return acc + Number(r.amount || 0); }, 0);
}

function renderPaymentsDashboard() {
  var now = new Date();
  var month = currentMonthKey(now);
  var since30 = new Date(now.getTime() - 30*86400000);
  var monthTotal = sumRenewals(function(r){ return isPaymentPaid(r) && r.createdAt && currentMonthKey(new Date(r.createdAt)) === month; });
  var last30 = sumRenewals(function(r){ return isPaymentPaid(r) && r.createdAt && new Date(r.createdAt) >= since30; });
  var total = sumRenewals(function(r){ return isPaymentPaid(r); });
  var pendingTotal = sumRenewals(function(r){ return isPaymentPending(r); });
  var pendingCount = (renewals || []).filter(function(r){ return isPaymentPending(r); }).length;
  var countMonth = (renewals || []).filter(function(r){ return r.createdAt && currentMonthKey(new Date(r.createdAt)) === month; }).length;
  var elMonth = document.getElementById('payMonthTotal');
  var el30 = document.getElementById('pay30Total');
  var elAll = document.getElementById('payAllTotal');
  var elCount = document.getElementById('payMonthCount');
  var elPendingCount = document.getElementById('payPendingCount');
  var elPendingTotal = document.getElementById('payPendingTotal');
  if (elMonth) elMonth.textContent = euro(monthTotal);
  if (el30) el30.textContent = euro(last30);
  if (elAll) elAll.textContent = euro(total);
  if (elCount) elCount.textContent = String(countMonth);
  if (elPendingCount) elPendingCount.textContent = String(pendingCount);
  if (elPendingTotal) elPendingTotal.textContent = euro(pendingTotal);

  var box = document.getElementById('paymentsHistory');
  if (!box) return;
  if (!renewals.length) {
    box.innerHTML = '<div class="emptyMini">Todavia no hay renovaciones registradas.</div>';
    return;
  }
  box.innerHTML = renewals.slice(0,100).map(function(r){
    var d = r.createdAt ? formatDateTimeEs(r.createdAt) : '-';
    var pending = isPaymentPending(r);
    var status = pending ? '<span class="paymentStatus pending">Pendiente de pago</span>' : '<span class="paymentStatus paid">Pagado</span>';
    var amountClass = pending ? 'paymentAmount pending' : 'paymentAmount';
    return '<div class="paymentItem '+(pending?'paymentItemPending':'')+'">' +
      '<div class="paymentItemTop">' +
        '<div class="paymentName">' + esc(renewalDisplayClientName(r)) + '</div>' +
        '<div class="'+amountClass+'">' + euro(r.amount) + '</div>' +
      '</div>' +
      '<div class="paymentMeta">' + status + ' · ' + esc(d) + ' · ' + esc(r.months || 0) + ' mes(es)' + (r.paymentMethod ? ' · ' + esc(r.paymentMethod) : '') + '</div>' +
      '<div class="paymentMeta">' + formatDate(r.previousExpiry) + ' → ' + formatDate(r.newExpiry) + '</div>' +
      (r.notes ? '<div class="paymentMeta">Notas: ' + esc(r.notes) + '</div>' : '') +
      '<div class="paymentActions">' +
        '<button class="paymentEditBtn" data-renewal-id="'+esc(r.id)+'" onclick="openEditRenewal(this.dataset.renewalId)">&#9998; Editar ingreso</button>' +
        (pending ? '<button data-renewal-id="'+esc(r.id)+'" onclick="markRenewalAsPaid(this.dataset.renewalId, this)">&#10003; Marcar pagado</button>' : '') +
        '<button class="paymentDeleteBtn" data-renewal-id="'+esc(r.id)+'" onclick="deleteRenewalFromStore(this.dataset.renewalId, this)">&#128465; Borrar</button>' +
      '</div>' +
    '</div>';
  }).join('');
  ensurePaymentDeleteButtons();
}

async function openPayments() {
  closeSheet('menuSheet','menuOverlay');
  openSheet('paymentsSheet','paymentsOverlay');
  var box = document.getElementById('paymentsHistory');
  if (box) box.innerHTML = '<div class="emptyMini">Cargando ingresos...</div>';
  await loadRenewals(false);
  setTimeout(ensurePaymentDeleteButtons, 100);
}

async function exportPaymentsExcel() {
  try {
    await loadRenewals(false);
    if (!renewals.length) { alert('Todavia no hay renovaciones para exportar.'); return; }
    var ws = XLSX.utils.json_to_sheet(buildRenewalExportRows());
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Renovaciones');
    XLSX.writeFile(wb, 'M17LIV3_renovaciones_' + new Date().toISOString().split('T')[0] + '.xlsx');
    if (typeof showToast === 'function') showToast('Ingresos exportados');
  } catch(ex) {
    if (typeof showToast === 'function') showToast('Error al exportar ingresos: ' + ex.message, 'error'); else alert('Error al exportar ingresos: ' + ex.message);
  }
}

function ensurePaymentDeleteButtons() {
  try {
    document.querySelectorAll('.paymentEditBtn[data-renewal-id]').forEach(function(editBtn){
      var renewalId = editBtn.getAttribute('data-renewal-id') || '';
      if (!renewalId) return;
      var actions = editBtn.closest('.paymentActions') || editBtn.parentElement;
      if (!actions) return;
      var existing = actions.querySelector('.paymentDeleteBtn[data-renewal-id="' + renewalId.replace(/"/g, '\\"') + '"]');
      if (existing) return;

      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'paymentDeleteBtn';
      delBtn.setAttribute('data-renewal-id', renewalId);
      delBtn.innerHTML = '&#128465; Borrar';
      delBtn.onclick = function(){
        deleteRenewalFromStore(renewalId, delBtn);
      };
      actions.appendChild(delBtn);
    });
  } catch(e) {
    console.warn('No se pudieron añadir botones de borrar', e);
  }
}

// ========== FIN RENOVACIONES E INGRESOS ==========


// ========== BALANCE / FINANZAS ==========
var FINANCE_MONTH_NAMES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

function financeRowToItem(row) {
  return {
    id: row.id || '',
    type: row.tipo || 'ingreso',
    concept: row.concepto || '',
    category: row.categoria || '',
    amount: Number(row.importe || 0),
    date: row.fecha || '',
    notes: row.notas || '',
    createdAt: row.created_at || ''
  };
}

function financeTodayIso() {
  return new Date().toISOString().split('T')[0];
}

function financeMonthKeyFromDate(value) {
  if (!value) return '';
  var d = new Date(value);
  if (isNaN(d.getTime())) return '';
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
}

function financeSelectedMonthKey() {
  var y = document.getElementById('financeYear');
  var m = document.getElementById('financeMonth');
  if (!y || !m) {
    var now = new Date();
    return now.getFullYear() + '-' + pad2(now.getMonth() + 1);
  }
  return y.value + '-' + pad2(Number(m.value || 1));
}

function financeCurrentViewMode() {
  var el = document.getElementById('financeViewMode');
  return el ? (el.value || 'year') : 'year';
}

function setFinanceViewMode(mode) {
  var el = document.getElementById('financeViewMode');
  if (el) el.value = mode || 'year';
}

function setFinanceFilterToDate(dateValue) {
  if (!dateValue) return;
  var d = new Date(dateValue);
  if (isNaN(d.getTime())) return;
  var monthEl = document.getElementById('financeMonth');
  var yearEl = document.getElementById('financeYear');
  if (monthEl) monthEl.value = String(d.getMonth() + 1);
  if (yearEl) {
    var year = String(d.getFullYear());
    var exists = Array.prototype.some.call(yearEl.options || [], function(o){ return String(o.value) === year; });
    if (!exists) {
      var opt = document.createElement('option');
      opt.value = year;
      opt.textContent = year;
      yearEl.appendChild(opt);
    }
    yearEl.value = year;
  }
}


function ensureFinanceYearRange() {
  var yearEl = document.getElementById('financeYear');
  if (!yearEl) return;

  var currentYear = new Date().getFullYear();
  var selected = yearEl.value || String(currentYear);

  for (var y = currentYear - 5; y <= currentYear + 25; y++) {
    var exists = Array.prototype.some.call(yearEl.options || [], function(o){
      return String(o.value) === String(y);
    });
    if (!exists) {
      var opt = document.createElement('option');
      opt.value = String(y);
      opt.textContent = String(y);
      yearEl.appendChild(opt);
    }
  }

  var opts = Array.prototype.slice.call(yearEl.options || []);
  opts.sort(function(a,b){ return Number(a.value) - Number(b.value); });
  yearEl.innerHTML = '';
  opts.forEach(function(o){ yearEl.appendChild(o); });

  if (selected) yearEl.value = selected;
}

function initFinanceSelectors() {
  var monthEl = document.getElementById('financeMonth');
  var yearEl = document.getElementById('financeYear');
  var viewEl = document.getElementById('financeViewMode');
  if (!monthEl || !yearEl) return;

  var now = new Date();
  if (!monthEl.options.length) {
    monthEl.innerHTML = FINANCE_MONTH_NAMES.map(function(name, i){
      return '<option value="'+(i+1)+'">'+name+'</option>';
    }).join('');
  }

  if (!yearEl.options.length) {
    var currentYear = now.getFullYear();
    var years = [];
    for (var y = currentYear - 5; y <= currentYear + 25; y++) years.push(y);
    yearEl.innerHTML = years.map(function(y){ return '<option value="'+y+'">'+y+'</option>'; }).join('');
  }

  monthEl.value = String(now.getMonth() + 1);
  yearEl.value = String(now.getFullYear());
  if (viewEl) viewEl.value = 'year';
  ensureFinanceYearRange();
}

async function loadFinanceMovements(showMsg) {
  try {
    if (!USE_SUPABASE) {
      try { financeMovements = JSON.parse(localStorage.getItem('m17_finance_movements') || '[]'); } catch(e) { financeMovements = []; }
      renderFinanceDashboard();
      return financeMovements;
    }

    var db = initSupabase();
    var result = await db.from(SUPABASE_FINANCE_TABLE).select('*').order('fecha', { ascending: false }).order('created_at', { ascending: false }).limit(1000);
    if (result.error) throw result.error;

    financeMovements = (result.data || []).map(financeRowToItem);
    renderFinanceDashboard();
    if (showMsg && typeof showToast === 'function') showToast('Balance actualizado');
    return financeMovements;
  } catch(ex) {
    console.error(ex);
    var box = document.getElementById('financeHistory');
    if (box) box.innerHTML = '<div class="emptyMini" style="color:var(--orange)">No se han podido cargar los movimientos. Revisa que hayas ejecutado el SQL de finanzas.</div>';
    if (showMsg && typeof showToast === 'function') showToast('Error al cargar balance: ' + ex.message, 'error');
    return [];
  }
}

function buildFinancePayloadFromForm() {
  var type = (document.getElementById('financeType') || {}).value || 'ingreso';
  var concept = ((document.getElementById('financeConcept') || {}).value || '').trim();
  var category = (document.getElementById('financeCategory') || {}).value || 'Otro';
  var amountRaw = ((document.getElementById('financeAmount') || {}).value || '').trim();
  var amount = parseEuroAmount(amountRaw);
  var date = (document.getElementById('financeDate') || {}).value || financeTodayIso();
  var notes = ((document.getElementById('financeNotes') || {}).value || '').trim();

  if (!concept) throw new Error('Escribe un concepto.');
  if (amountRaw === '' || isNaN(amount)) throw new Error('Importe no válido. Ejemplo: 750 o 120.');
  if (!date) throw new Error('Selecciona una fecha.');

  return {
    type: type,
    concept: concept,
    category: category,
    amount: amount,
    date: date,
    notes: notes
  };
}

function clearFinanceForm() {
  var ids = ['financeAmount','financeConcept','financeNotes'];
  ids.forEach(function(id){ var el = document.getElementById(id); if (el) el.value = ''; });
  var type = document.getElementById('financeType');
  var cat = document.getElementById('financeCategory');
  var date = document.getElementById('financeDate');
  var err = document.getElementById('financeError');
  if (type) type.value = 'ingreso';
  if (cat) cat.value = 'Otro';
  if (date) date.value = financeTodayIso();
  if (err) { err.textContent = ''; err.style.display = 'none'; }
}

function fillFinanceQuick(kind) {
  clearFinanceForm();
  var type = document.getElementById('financeType');
  var amount = document.getElementById('financeAmount');
  var concept = document.getElementById('financeConcept');
  var category = document.getElementById('financeCategory');
  var notes = document.getElementById('financeNotes');
  var date = document.getElementById('financeDate');
  if (date) date.value = financeTodayIso();

  if (kind === 'gastoProveedor') {
    if (type) type.value = 'gasto';
    if (amount) amount.value = '750';
    if (concept) concept.value = 'Gasto Panel K13';
    if (category) category.value = 'Panel K13';
    if (notes) notes.value = 'Recarga del Panel K13';
  } else if (kind === 'ingresoPeliculas') {
    if (type) type.value = 'ingreso';
    if (amount) amount.value = '120';
    if (concept) concept.value = 'Ingreso Jordan Pelis / Series';
    if (category) category.value = 'Jordan Pelis / Series';
    if (notes) notes.value = 'Ingreso mensual aproximado Jordan Pelis / Series';
  }
}

async function saveFinanceMovement(btn) {
  var err = document.getElementById('financeError');
  var oldText = btn ? btn.textContent : '';
  try {
    if (err) { err.textContent = ''; err.style.display = 'none'; }
    var item = buildFinancePayloadFromForm();
    if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }

    var saved;
    if (USE_SUPABASE) {
      var db = initSupabase();
      var payload = {
        tipo: item.type,
        concepto: item.concept,
        categoria: item.category,
        importe: item.amount,
        fecha: item.date,
        notas: item.notes
      };
      var result = await db.from(SUPABASE_FINANCE_TABLE).insert(payload).select('*').single();
      if (result.error) throw result.error;
      saved = financeRowToItem(result.data);
    } else {
      saved = Object.assign({}, item, { id: genId(), createdAt: new Date().toISOString() });
      financeMovements.unshift(saved);
      localStorage.setItem('m17_finance_movements', JSON.stringify(financeMovements));
    }

    if (!financeMovements.find(function(x){ return String(x.id) === String(saved.id); })) financeMovements.unshift(saved);

    // Mostramos el movimiento en su año automáticamente. Si estás en vista mensual,
    // también se cambia al mes correspondiente.
    setFinanceFilterToDate(saved.date || item.date);

    clearFinanceForm();
    var d = document.getElementById('financeDate');
    if (d) d.value = saved.date || item.date || financeTodayIso();
    renderFinanceDashboard();
    if (typeof showToast === 'function') showToast('Movimiento guardado y mostrado en su año');
  } catch(ex) {
    var msg = ex && ex.message ? ex.message : 'No se pudo guardar.';
    if (err) { err.textContent = msg; err.style.display = 'block'; }
    else alert(msg);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = oldText || 'Guardar movimiento'; }
  }
}

async function deleteFinanceMovement(id, btn) {
  var item = (financeMovements || []).find(function(x){ return String(x.id) === String(id); });
  if (!item) return;
  var ok = confirm('¿Borrar este movimiento?\n\n' + item.concept + ' · ' + euro(item.amount));
  if (!ok) return;

  var oldText = btn ? btn.textContent : '';
  try {
    if (btn) { btn.disabled = true; btn.textContent = 'Borrando...'; }
    if (USE_SUPABASE) {
      var db = initSupabase();
      var result = await db.from(SUPABASE_FINANCE_TABLE).delete().eq('id', id);
      if (result.error) throw result.error;
    }

    financeMovements = (financeMovements || []).filter(function(x){ return String(x.id) !== String(id); });
    if (!USE_SUPABASE) localStorage.setItem('m17_finance_movements', JSON.stringify(financeMovements));
    renderFinanceDashboard();
    if (typeof showToast === 'function') showToast('Movimiento borrado');
  } catch(ex) {
    if (typeof showToast === 'function') showToast('Error al borrar: ' + ex.message, 'error'); else alert('Error al borrar: ' + ex.message);
    if (btn) { btn.disabled = false; btn.textContent = oldText || 'Borrar'; }
  }
}

async function editFinanceMovement(id) {
  var item = (financeMovements || []).find(function(x){ return String(x.id) === String(id); });
  if (!item) return;

  var concept = prompt('Concepto:', item.concept || '');
  if (concept === null) return;
  concept = concept.trim();
  if (!concept) { alert('El concepto no puede estar vacío.'); return; }

  var amountInput = prompt('Importe:', String(item.amount || 0).replace('.', ','));
  if (amountInput === null) return;
  var amount = parseEuroAmount(amountInput);
  if (isNaN(amount)) { alert('Importe no válido.'); return; }

  var type = prompt('Tipo: ingreso o gasto', item.type || 'ingreso');
  if (type === null) return;
  type = String(type || '').toLowerCase().trim();
  if (type !== 'ingreso' && type !== 'gasto') { alert('Tipo no válido. Usa ingreso o gasto.'); return; }

  var date = prompt('Fecha YYYY-MM-DD:', item.date || financeTodayIso());
  if (date === null) return;
  date = String(date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { alert('Fecha no válida. Usa formato YYYY-MM-DD.'); return; }

  // La categoría se conserva internamente por compatibilidad, pero ya no se pide al editar.
  var category = item.category || 'Otro';

  var notes = prompt('Notas:', item.notes || '');
  if (notes === null) return;

  try {
    if (USE_SUPABASE) {
      var db = initSupabase();
      var result = await db.from(SUPABASE_FINANCE_TABLE).update({
        tipo: type,
        concepto: concept,
        categoria: category || 'Otro',
        importe: amount,
        fecha: date,
        notas: notes || ''
      }).eq('id', id).select('*').maybeSingle();
      if (result.error) throw result.error;
      if (result.data) {
        var updated = financeRowToItem(result.data);
        var ix = financeMovements.findIndex(function(x){ return String(x.id) === String(id); });
        if (ix >= 0) financeMovements[ix] = updated;
      }
    } else {
      Object.assign(item, { type: type, concept: concept, category: category || 'Otro', amount: amount, date: date, notes: notes || '' });
      localStorage.setItem('m17_finance_movements', JSON.stringify(financeMovements));
    }
    renderFinanceDashboard();
    if (typeof showToast === 'function') showToast('Movimiento editado');
  } catch(ex) {
    if (typeof showToast === 'function') showToast('Error al editar: ' + ex.message, 'error'); else alert('Error al editar: ' + ex.message);
  }
}

function financePaidRenewals() {
  return (renewals || []).filter(function(r){ return isPaymentPaid(r); });
}

function financeRenewalDate(r) {
  return r.createdAt || r.paymentPaidAt || '';
}

function financeSumPaidRenewals(filterFn) {
  return financePaidRenewals().filter(filterFn || function(){ return true; }).reduce(function(acc, r){ return acc + Number(r.amount || 0); }, 0);
}

function financeSumMovements(type, filterFn) {
  return (financeMovements || []).filter(function(m){
    return (!type || m.type === type) && (!filterFn || filterFn(m));
  }).reduce(function(acc, m){ return acc + Number(m.amount || 0); }, 0);
}

function financePeriodFilter() {
  var selectedMonth = financeSelectedMonthKey();
  var selectedYear = selectedMonth.slice(0,4);
  var viewMode = financeCurrentViewMode();
  var isYearView = viewMode === 'year';

  var inSelectedMonth = function(dateValue){ return financeMonthKeyFromDate(dateValue) === selectedMonth; };
  var inSelectedYear = function(dateValue){ return String(dateValue || '').slice(0,4) === selectedYear; };

  return {
    selectedMonth: selectedMonth,
    selectedYear: selectedYear,
    viewMode: viewMode,
    isYearView: isYearView,
    inPeriod: isYearView ? inSelectedYear : inSelectedMonth,
    inYear: inSelectedYear,
    label: isYearView ? 'año' : 'mes'
  };
}


function financeMonthlyTotals(year) {
  var rows = [];
  for (var i = 1; i <= 12; i++) {
    var key = year + '-' + pad2(i);
    var inMonth = function(dateValue){ return financeMonthKeyFromDate(dateValue) === key; };
    var clientIncome = financeSumPaidRenewals(function(r){ return inMonth(financeRenewalDate(r)); });
    var otherIncome = financeSumMovements('ingreso', function(m){ return inMonth(m.date); });
    var expense = financeSumMovements('gasto', function(m){ return inMonth(m.date); });
    var income = clientIncome + otherIncome;
    var profit = income - expense;
    rows.push({month: FINANCE_MONTH_NAMES[i-1].slice(0,3), clientIncome: clientIncome, otherIncome: otherIncome, income: income, expense: expense, profit: profit});
  }
  return rows;
}

function financeBarsChartHtml(title, rows, key, className) {
  var max = rows.reduce(function(acc, r){ return Math.max(acc, Math.abs(Number(r[key] || 0))); }, 1);
  return '<div class="financeChartCard">' +
    '<div class="financeChartTitle">'+title+'</div>' +
    '<div class="financeBarChart">' +
      rows.map(function(r){
        var val = Number(r[key] || 0);
        var h = Math.max(4, Math.round((Math.abs(val) / max) * 100));
        return '<div class="financeBarCol" title="'+r.month+' · '+euro(val)+'">' +
          '<div class="financeBarVal">'+(val ? euro(val) : '')+'</div>' +
          '<div class="financeBarTrack"><div class="financeBar '+className+(val < 0 ? ' negative':'')+'" style="height:'+h+'%"></div></div>' +
          '<div class="financeBarLabel">'+r.month+'</div>' +
        '</div>';
      }).join('') +
    '</div>' +
  '</div>';
}


function financeMonthComparisonHtml(rows) {
  var now = new Date();
  var currentIndex = now.getMonth();
  var prevIndex = currentIndex === 0 ? 11 : currentIndex - 1;
  var cur = rows[currentIndex] || {income:0, expense:0, profit:0};
  var prev = rows[prevIndex] || {income:0, expense:0, profit:0};
  var diff = function(a,b){ return Number(a || 0) - Number(b || 0); };
  var cls = function(v){ return v >= 0 ? 'positive' : 'negative'; };

  return '<div class="financeComparisonCard">' +
    '<div class="financeChartTitle">Mes actual vs mes anterior</div>' +
    '<div class="financeCompareGrid">' +
      '<div><span>Ingresos</span><strong>'+euro(cur.income)+'</strong><small class="'+cls(diff(cur.income, prev.income))+'">'+(diff(cur.income, prev.income)>=0?'+ ':'')+euro(diff(cur.income, prev.income))+'</small></div>' +
      '<div><span>Gastos</span><strong>'+euro(cur.expense)+'</strong><small class="'+cls(-diff(cur.expense, prev.expense))+'">'+(diff(cur.expense, prev.expense)>=0?'+ ':'')+euro(diff(cur.expense, prev.expense))+'</small></div>' +
      '<div><span>Beneficio</span><strong>'+euro(cur.profit)+'</strong><small class="'+cls(diff(cur.profit, prev.profit))+'">'+(diff(cur.profit, prev.profit)>=0?'+ ':'')+euro(diff(cur.profit, prev.profit))+'</small></div>' +
    '</div>' +
  '</div>';
}

function financeIncomeBreakdownHtml(rows) {
  return financeBarsChartHtml('Ingresos clientes', rows, 'clientIncome', 'income') +
         financeBarsChartHtml('Ingresos externos', rows, 'otherIncome', 'incomeAlt');
}

function financeChartsHtml(year) {
  var rows = financeMonthlyTotals(year);
  return financeMonthComparisonHtml(rows) +
         financeBarsChartHtml('Ingresos totales por mes', rows, 'income', 'income') +
         financeIncomeBreakdownHtml(rows) +
         financeBarsChartHtml('Gastos por mes', rows, 'expense', 'expense') +
         financeBarsChartHtml('Beneficio por mes', rows, 'profit', 'profit');
}

function financeMonthSummaryHtml(year) {
  var rows = [];
  for (var i = 1; i <= 12; i++) {
    var key = year + '-' + pad2(i);
    var inMonth = function(dateValue){ return financeMonthKeyFromDate(dateValue) === key; };

    var clientIncome = financeSumPaidRenewals(function(r){ return inMonth(financeRenewalDate(r)); });
    var otherIncome = financeSumMovements('ingreso', function(m){ return inMonth(m.date); });
    var expense = financeSumMovements('gasto', function(m){ return inMonth(m.date); });
    var profit = clientIncome + otherIncome - expense;
    var hasAny = clientIncome || otherIncome || expense;

    rows.push(
      '<div class="financeMonthCard '+(hasAny?'hasData':'')+'">' +
        '<div class="financeMonthTitle">'+FINANCE_MONTH_NAMES[i-1]+'</div>' +
        '<div class="financeMonthLine"><span>Clientes</span><strong>'+euro(clientIncome)+'</strong></div>' +
        '<div class="financeMonthLine"><span>Otros</span><strong>'+euro(otherIncome)+'</strong></div>' +
        '<div class="financeMonthLine expense"><span>Gastos</span><strong>'+euro(expense)+'</strong></div>' +
        '<div class="financeMonthLine profit '+(profit < 0 ? 'negative' : '')+'"><span>Beneficio</span><strong>'+euro(profit)+'</strong></div>' +
      '</div>'
    );
  }
  return rows.join('');
}

function renderFinanceDashboard() {
  var box = document.getElementById('financeHistory');
  var summaryBox = document.getElementById('financeMonthlySummary');
  var p = financePeriodFilter();

  var monthGroup = document.getElementById('financeMonthGroup');
  if (monthGroup) monthGroup.style.display = p.isYearView ? 'none' : '';

  var setText = function(id, txt){ var el = document.getElementById(id); if (el) el.textContent = txt; };
  setText('finClientIncomeLabel', 'Ingresos clientes ' + p.label);
  setText('finOtherIncomeLabel', 'Otros ingresos ' + p.label);
  setText('finExpenseLabel', 'Gastos ' + p.label);
  setText('finProfitLabel', 'Beneficio ' + p.label);
  setText('finMovementCountLabel', 'Movimientos ' + p.label);
  setText('financeHistoryTitle', p.isYearView ? 'Historial ingresos / gastos del año' : 'Historial ingresos / gastos del mes');

  var clientIncomePeriod = financeSumPaidRenewals(function(r){ return p.inPeriod(financeRenewalDate(r)); });
  var clientIncomeYear = financeSumPaidRenewals(function(r){ return p.inYear(financeRenewalDate(r)); });

  var otherIncomePeriod = financeSumMovements('ingreso', function(m){ return p.inPeriod(m.date); });
  var otherIncomeYear = financeSumMovements('ingreso', function(m){ return p.inYear(m.date); });
  var expensePeriod = financeSumMovements('gasto', function(m){ return p.inPeriod(m.date); });
  var expenseYear = financeSumMovements('gasto', function(m){ return p.inYear(m.date); });

  var incomePeriod = clientIncomePeriod + otherIncomePeriod;
  var incomeYear = clientIncomeYear + otherIncomeYear;
  var profitPeriod = incomePeriod - expensePeriod;
  var profitYear = incomeYear - expenseYear;

  var set = function(id, val){ var el = document.getElementById(id); if (el) el.textContent = val; };
  set('finClientIncomeMonth', euro(clientIncomePeriod));
  set('finOtherIncomeMonth', euro(otherIncomePeriod));
  set('finExpenseMonth', euro(expensePeriod));
  set('finProfitMonth', euro(profitPeriod));
  set('finIncomeYear', euro(incomeYear));
  set('finExpenseYear', euro(expenseYear));
  set('finProfitYear', euro(profitYear));
  var historyRenewalCount = financePaidRenewals().filter(function(r){ return p.inPeriod(financeRenewalDate(r)); }).length;
  var historyExternalCount = (financeMovements || []).filter(function(m){ return p.inPeriod(m.date); }).length;
  set('finMovementCountMonth', String(historyRenewalCount + historyExternalCount));

  ['finProfitMonth','finProfitYear'].forEach(function(id){
    var el = document.getElementById(id);
    if (el) el.style.color = (id === 'finProfitMonth' ? profitPeriod : profitYear) >= 0 ? 'var(--green)' : 'var(--red)';
  });

  if (summaryBox) {
    summaryBox.style.display = p.isYearView ? 'grid' : 'none';
    summaryBox.innerHTML = p.isYearView ? financeMonthSummaryHtml(p.selectedYear) : '';
  }
  var chartBox = document.getElementById('financeCharts');
  var chartHeader = document.querySelector('.financeChartsHeader');
  if (chartBox) {
    chartBox.style.display = p.isYearView ? 'grid' : 'none';
    chartBox.innerHTML = p.isYearView ? financeChartsHtml(p.selectedYear) : '';
  }
  if (chartHeader) chartHeader.style.display = p.isYearView ? '' : 'none';
  updateHomeMiniPanel();

  if (!box) return;

  var renewalHistory = financePaidRenewals()
    .filter(function(r){ return p.inPeriod(financeRenewalDate(r)); })
    .map(function(r){
      return {
        source: 'renewal',
        id: r.id || '',
        type: 'ingreso',
        concept: renewalDisplayConcept(r),
        category: 'Renovaciones clientes',
        amount: Number(r.amount || 0),
        date: financeRenewalDate(r) ? String(financeRenewalDate(r)).split('T')[0] : '',
        notes: r.notes || '',
        paymentMethod: r.paymentMethod || '',
        previousExpiry: r.previousExpiry || '',
        newExpiry: r.newExpiry || ''
      };
    });

  var externalHistory = (financeMovements || [])
    .filter(function(m){ return p.inPeriod(m.date); })
    .map(function(m){
      return {
        source: 'manual',
        id: m.id || '',
        type: m.type || 'ingreso',
        concept: m.concept || m.concepto || m.category || 'Movimiento',
        category: m.category || 'Otro',
        amount: Number(m.amount || 0),
        date: m.date || '',
        notes: m.notes || '',
        paymentMethod: ''
      };
    });

  var list = renewalHistory.concat(externalHistory);
  list.sort(function(a,b){ return String(b.date || '').localeCompare(String(a.date || '')); });

  if (!list.length) {
    var otherPeriods = []
      .concat((financeMovements || []).map(function(m){
        return p.isYearView ? String(m.date || '').slice(0,4) : financeMonthKeyFromDate(m.date);
      }))
      .concat(financePaidRenewals().map(function(r){
        var d = financeRenewalDate(r);
        return p.isYearView ? String(d || '').slice(0,4) : financeMonthKeyFromDate(d);
      }))
      .filter(Boolean);

    var uniquePeriods = Array.from(new Set(otherPeriods)).sort().reverse();

    if (uniquePeriods.length) {
      box.innerHTML = '<div class="emptyMini">No hay movimientos para esta vista. Hay movimientos en: ' +
        uniquePeriods.slice(0,8).map(function(k){
          return p.isYearView ? k : (k.slice(5,7) + '/' + k.slice(0,4));
        }).join(', ') +
        '. Cambia los filtros de arriba para verlos.</div>';
    } else {
      box.innerHTML = '<div class="emptyMini">No hay movimientos registrados todavía.</div>';
    }
    return;
  }

  box.innerHTML = list.map(function(m){
    var isExpense = m.type === 'gasto';
    var isRenewal = m.source === 'renewal';
    var amountClass = isExpense ? 'paymentAmount expense' : 'paymentAmount';
    var amountPrefix = isExpense ? '- ' : '+ ';
    var metaType = isRenewal ? 'Ingreso renovación cliente' : (isExpense ? 'Gasto' : 'Ingreso externo');
    var extraMeta = '';

    if (isRenewal) {
      extraMeta = '<div class="paymentMeta">Periodo: ' + formatDate(m.previousExpiry) + ' → ' + formatDate(m.newExpiry) + (m.paymentMethod ? ' · ' + esc(m.paymentMethod) : '') + '</div>';
    }

    return '<div class="paymentItem financeItem '+(isExpense?'financeExpense':'financeIncome')+' '+(isRenewal?'financeRenewal':'')+'">' +
      '<div class="paymentItemTop">' +
        '<div class="paymentName">'+esc(m.concept)+'</div>' +
        '<div class="'+amountClass+'">'+amountPrefix+euro(m.amount)+'</div>' +
      '</div>' +
      '<div class="paymentMeta">'+metaType+' · '+formatDate(m.date)+' · '+esc(m.category || 'Otro')+'</div>' +
      extraMeta +
      (m.notes ? '<div class="paymentMeta">Notas: '+esc(m.notes)+'</div>' : '') +
      '<div class="paymentActions">' +
        (isRenewal
          ? '<button class="paymentEditBtn" data-renewal-id="'+esc(m.id)+'" onclick="openEditRenewal(this.dataset.renewalId)">&#9998; Editar renovación</button><button class="paymentDeleteBtn" data-renewal-id="'+esc(m.id)+'" onclick="deleteRenewalFromStore(this.dataset.renewalId, this)">&#128465; Borrar</button>'
          : '<button onclick="editFinanceMovement(\''+esc(m.id)+'\')">&#9998; Editar</button><button class="paymentDeleteBtn" onclick="deleteFinanceMovement(\''+esc(m.id)+'\', this)">&#128465; Borrar</button>'
        ) +
      '</div>' +
    '</div>';
  }).join('');
}

async function openFinanceBalance() {
  closeSheet('menuSheet','menuOverlay');
  initFinanceSelectors();
  ensureFinanceYearRange();
  setFinanceViewMode('year');
  var now = new Date();
  var monthEl = document.getElementById('financeMonth');
  var yearEl = document.getElementById('financeYear');
  if (monthEl) monthEl.value = String(now.getMonth() + 1);
  if (yearEl) yearEl.value = String(now.getFullYear());
  var d = document.getElementById('financeDate');
  if (d && !d.value) d.value = financeTodayIso();
  openSheet('financeSheet','financeOverlay');

  var box = document.getElementById('financeHistory');
  if (box) box.innerHTML = '<div class="emptyMini">Cargando balance...</div>';

  await loadRenewals(false);
  await loadFinanceMovements(false);
}

function buildFinanceExportRows() {
  var rows = [];
  (renewals || []).forEach(function(r){
    if (!isPaymentPaid(r)) return;
    rows.push({
      'Tipo': 'Ingreso cliente',
      'Concepto': 'Renovación ' + renewalDisplayClientName(r),
      'Categoría': 'Renovaciones',
      'Importe': Number(r.amount || 0),
      'Fecha': financeRenewalDate(r) ? String(financeRenewalDate(r)).split('T')[0] : '',
      'Notas': r.notes || ''
    });
  });
  (financeMovements || []).forEach(function(m){
    rows.push({
      'Tipo': m.type === 'gasto' ? 'Gasto' : 'Ingreso externo',
      'Concepto': m.concept || '',
      'Categoría': m.category || '',
      'Importe': m.type === 'gasto' ? -Number(m.amount || 0) : Number(m.amount || 0),
      'Fecha': m.date || '',
      'Notas': m.notes || ''
    });
  });
  return rows;
}

function buildFinanceSummaryRows() {
  var years = {};
  buildFinanceExportRows().forEach(function(row){
    var year = String(row.Fecha || '').slice(0,4) || 'Sin fecha';
    if (!years[year]) years[year] = {year: year, income: 0, expense: 0};
    var amt = Number(row.Importe || 0);
    if (amt >= 0) years[year].income += amt;
    else years[year].expense += Math.abs(amt);
  });
  return Object.keys(years).sort().map(function(y){
    var item = years[y];
    return {
      'Año': item.year,
      'Ingresos': item.income,
      'Gastos': item.expense,
      'Beneficio': item.income - item.expense
    };
  });
}

async function exportFinanceExcel() {
  try {
    await loadRenewals(false);
    await loadFinanceMovements(false);
    var rows = buildFinanceExportRows();
    if (!rows.length) { alert('Todavía no hay datos de balance para exportar.'); return; }

    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Balance');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(buildFinanceSummaryRows()), 'Resumen anual');
    XLSX.writeFile(wb, 'M17LIV3_balance_' + new Date().toISOString().split('T')[0] + '.xlsx');
    if (typeof showToast === 'function') showToast('Balance exportado');
  } catch(ex) {
    if (typeof showToast === 'function') showToast('Error al exportar balance: ' + ex.message, 'error'); else alert('Error al exportar balance: ' + ex.message);
  }
}
// ========== FIN BALANCE / FINANZAS ==========



// ========== CATÁLOGOS PERSONALIZABLES ==========
var SUPABASE_CATALOG_TABLE = CONFIG.supabaseCatalogTable || 'm17_configuraciones';
var OTHER_APP_NAME = 'OTRA APP NO CONOCIDA';
var DEFAULT_PANEL_LINKS = [
  { key: 'ibo', label: 'Panel IBO', emoji:'🌐', url: 'https://damaplay.top/panelr/m17live/' },
  { key: 'kds', label: 'Panel KDS PLAYER', emoji:'📺', url: '' },
  { key: 'k13', label: 'Panel K13', emoji:'⚡', url: '' },
  { key: 'jordan', label: 'Panel Jordan', emoji:'👑', url: '' }
];
var PANEL_EMOJIS = ['🌐','📺','⚡','👑','🚀','⭐','🔥','🛡️','🔐','🔑','💻','📱','🎬','🎮','⚙️','📊','🔗','🏠','💎','🛰️','🎯','🟢','🟣','🧩','📡','🛠️','💬','🎵'];
var PANEL_LOCAL_KEY = 'm17_panel_catalog_v2';
var APPS_LOCAL_KEY = 'm17_apps_catalog_v1';
var panelCatalogReady = false;
var appsCatalogReady = false;
var panelCatalogRequest = 0;
var appsCatalogRequest = 0;

function normalizePanelUrl(value) {
  var url = String(value || '').trim();
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(url) && !/^[^/]+:\d+(?:\/|$)/.test(url)) return '';
    url = 'https://' + url;
  }
  try {
    var parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) return '';
    return parsed.href;
  } catch(e) { return ''; }
}
function normalizePanels(rows) {
  var seen = new Set();
  return (Array.isArray(rows)?rows:[]).filter(function(p){return p && typeof p==='object';}).map(function(p){
    return {key:String(p.key||genId()),label:String(p.label||'').trim(),emoji:String(p.emoji||'🌐').trim()||'🌐',url:normalizePanelUrl(p.url)};
  }).filter(function(p){if(!p.label || seen.has(p.key))return false;seen.add(p.key);return true;});
}
function panelLinksMerged(rows) {
  return DEFAULT_PANEL_LINKS.map(function(base){
    var found = (rows||[]).find(function(r){return r.key===base.key;});
    return Object.assign({},base,found?{url:normalizePanelUrl(found.url)}:{});
  });
}
function normalizeAppsCatalog(rows) {
  var seen=new Set();
  return (Array.isArray(rows)?rows:[]).filter(function(a){return a && typeof a==='object';}).map(function(a){
    var name=String(a.name||'').trim();
    return {name:name,needsMac:name!==OTHER_APP_NAME && !!a.needsMac,needsCode:name!==OTHER_APP_NAME && !!a.needsCode,isOther:name===OTHER_APP_NAME};
  }).filter(function(a){var k=a.name.toLocaleLowerCase('es');if(!k||seen.has(k))return false;seen.add(k);return true;});
}
async function catalogOwner() {
  var res=await initSupabase().auth.getUser();
  if(res.error) throw res.error;
  if(!res.data || !res.data.user) throw new Error('Inicia sesión para guardar la configuración.');
  return res.data.user.id;
}
async function readManagedCatalog(key) {
  if(!USE_SUPABASE) {
    var raw=localStorage.getItem(key==='paneles'?PANEL_LOCAL_KEY:APPS_LOCAL_KEY);
    return raw===null ? null : JSON.parse(raw);
  }
  var owner=await catalogOwner();
  var result=await initSupabase().from(SUPABASE_CATALOG_TABLE).select('contenido').eq('owner_id',owner).eq('clave',key).maybeSingle();
  if(result.error) throw result.error;
  return result.data ? result.data.contenido : null;
}
async function writeManagedCatalog(key, rows) {
  if(!USE_SUPABASE) {
    localStorage.setItem(key==='paneles'?PANEL_LOCAL_KEY:APPS_LOCAL_KEY,JSON.stringify(rows));
    return;
  }
  var owner=await catalogOwner();
  var result=await initSupabase().from(SUPABASE_CATALOG_TABLE).upsert({owner_id:owner,clave:key,contenido:rows,updated_at:new Date().toISOString()},{onConflict:'owner_id,clave'});
  if(result.error) throw result.error;
}
async function loadLegacyPanelLinks() {
  if(!USE_SUPABASE) {
    try{return panelLinksMerged(JSON.parse(localStorage.getItem('m17_panel_links_v1')||'[]'));}catch(e){return panelLinksMerged([]);}
  }
  var owner=await catalogOwner();
  var result=await initSupabase().from(SUPABASE_PANEL_LINKS_TABLE).select('*').eq('owner_id',owner);
  if(result.error) throw result.error;
  var rows=(result.data||[]).map(function(r){return {key:r.panel_key||r.key,label:r.label,url:r.url};});
  // Mantiene también aquellos enlaces adicionales existentes en la tabla anterior.
  return panelLinksMerged(rows).concat(normalizePanels(rows.filter(function(r){return r.key && !DEFAULT_PANEL_LINKS.some(function(d){return d.key===r.key;});})));
}
async function loadPanelLinksFromStore(showErrors) {
  var request=++panelCatalogRequest;
  try {
    var rows=await readManagedCatalog('paneles');
    if(rows===null) rows=await loadLegacyPanelLinks();
    if(request===panelCatalogRequest){panelLinks=normalizePanels(rows);panelCatalogReady=true;}
  } catch(e) {
    console.warn('Configuración de paneles no disponible',e);
    if(request===panelCatalogRequest) {
      panelCatalogReady=false;
      try {
        var legacy=await loadLegacyPanelLinks();
        if(request===panelCatalogRequest) panelLinks=legacy;
      }catch(ex){if(request===panelCatalogRequest && !panelLinks.length)panelLinks=panelLinksMerged([]);}
      if(showErrors)showToast('No se pudo cargar la configuración online.', 'error');
    }
  }
  renderPanelLinks();
  return panelLinks;
}
async function loadAppsCatalogFromStore(showErrors) {
  var request=++appsCatalogRequest;
  try {
    var rows=await readManagedCatalog('apps');
    if(request===appsCatalogRequest){APPS=normalizeAppsCatalog(rows===null?DEFAULT_APPS:rows);appsCatalogReady=true;}
  }catch(e){
    console.warn('Catálogo de apps no disponible',e);
    if(request===appsCatalogRequest){appsCatalogReady=false;if(showErrors) showToast('No se pudo cargar el configurador online.', 'error');}
  }
  return APPS;
}
function renderPanelLinks() {
  var grid=document.getElementById('homePanelLinksGrid');if(!grid)return;
  grid.replaceChildren();
  var rows=panelLinks.length||panelCatalogReady?panelLinks:DEFAULT_PANEL_LINKS;
  if(!rows.length){
    var empty=document.createElement('p');empty.className='panelLinksEditorIntro';empty.textContent='Sin accesos rápidos. Añade tu primer panel.';grid.append(empty);return;
  }
  rows.forEach(function(p){
    var card=document.createElement('button');card.type='button';card.className='homePanelLinkCard'+(normalizePanelUrl(p.url)?'':' disabled');
    card.dataset.panelKey=p.key;
    var emoji=document.createElement('span');emoji.textContent=p.emoji;emoji.setAttribute('aria-hidden','true');
    var title=document.createElement('strong');title.textContent=p.label;
    var status=document.createElement('small');status.textContent=normalizePanelUrl(p.url)?'Abrir panel':'Sin enlace';
    card.append(emoji,title,status);card.onclick=function(){openPanelLink(p.key);};grid.append(card);
  });
}
function refreshPanelLinksSoon() {
  renderPanelLinks();
  if(!USE_SUPABASE || document.getElementById('appPage').classList.contains('active')) {
    loadPanelLinksFromStore(false);
    loadAppsCatalogFromStore(false);
  }
}
function openPanelLink(key) {
  var p=panelLinks.find(function(x){return x.key===key;})||(!panelCatalogReady?DEFAULT_PANEL_LINKS.find(function(x){return x.key===key;}):null);
  if(!p||!normalizePanelUrl(p.url)){showToast('Todavía no hay enlace configurado.','warning');openPanelLinksEditor();return;}
  window.open(normalizePanelUrl(p.url),'_blank','noopener,noreferrer');
}
function catalogField(label, value, className, type, placeholder) {
  var wrap=document.createElement('label');wrap.className='catalogField';
  var txt=document.createElement('span');txt.textContent=label;
  var input=document.createElement('input');input.type=type||'text';input.className=className;input.value=value||'';input.placeholder=placeholder||'';
  input.autocomplete='off';wrap.append(txt,input);return wrap;
}
function catalogButton(text, title, action, className) {
  var btn=document.createElement('button');btn.type='button';btn.className=className||'catalogMiniBtn';btn.textContent=text;btn.title=title;btn.setAttribute('aria-label',title);btn.onclick=action;return btn;
}
function catalogRowHeader(row, title, list) {
  var top=document.createElement('div');top.className='catalogRowHeader';
  var h=document.createElement('strong');h.textContent=title;
  var buttons=document.createElement('div');buttons.className='catalogRowActions';
  buttons.append(
    catalogButton('↑','Subir',function(){if(row.previousElementSibling) list.insertBefore(row,row.previousElementSibling);}),
    catalogButton('↓','Bajar',function(){if(row.nextElementSibling) list.insertBefore(row.nextElementSibling,row);}),
    catalogButton('✕','Quitar',function(){row.remove();},'catalogMiniBtn catalogDelete')
  );
  top.append(h,buttons);return top;
}
function addPanelCatalogRow(p) {
  p=p||{};var list=document.getElementById('panelCatalogRows');
  var row=document.createElement('div');row.className='managedCatalogRow';row.dataset.key=p.key||genId();
  row.append(catalogRowHeader(row,'Acceso rápido',list));
  var basic=document.createElement('div');basic.className='panelCatalogBasic';
  var icon=catalogField('Emoticono',p.emoji||'🌐','catalogEmoji','text','🌐');
  var input=icon.querySelector('input');input.maxLength=24;input.setAttribute('aria-label','Emoticono personalizado');
  basic.append(icon,catalogField('Nombre',p.label,'catalogName','text','Ej. Mi panel'));
  row.append(basic,catalogField('Enlace',p.url,'catalogUrl','text','https://...'));
  var palette=document.createElement('details');palette.className='emojiPicker';
  var summary=document.createElement('summary');summary.textContent='Elegir emoticono';palette.append(summary);
  var emojis=document.createElement('div');emojis.className='emojiGrid';
  PANEL_EMOJIS.forEach(function(e){emojis.append(catalogButton(e,'Elegir '+e,function(){input.value=e;palette.open=false;},'emojiChoice'));});
  palette.append(emojis);row.append(palette);list.append(row);
}
async function openPanelLinksEditor() {
  await loadPanelLinksFromStore(true);
  var list=document.getElementById('panelCatalogRows');list.replaceChildren();panelLinks.forEach(addPanelCatalogRow);
  document.getElementById('panelLinksEditorStatus').textContent=panelCatalogReady?(USE_SUPABASE?'Los cambios se sincronizan con tu cuenta.':'Los cambios se guardan en este dispositivo.'):'No disponible. Comprueba la conexión o ejecuta la actualización SQL incluida.';
  document.getElementById('savePanelCatalogBtn').disabled=!panelCatalogReady;
  openSheet('panelLinksSheet','panelLinksOverlay');
}
async function savePanelLinksEditor() {
  var btn=document.getElementById('savePanelCatalogBtn'), st=document.getElementById('panelLinksEditorStatus');
  try {
    if(!panelCatalogReady)throw new Error('La configuración online no está disponible.');
    var rows=Array.from(document.querySelectorAll('#panelCatalogRows .managedCatalogRow')).map(function(row,i){
      var label=row.querySelector('.catalogName').value.trim(), raw=row.querySelector('.catalogUrl').value.trim(), url=normalizePanelUrl(raw);
      if(!label)throw new Error('Escribe el nombre del panel '+(i+1)+'.');
      if(raw&&!url)throw new Error('Enlace no válido en '+label+'. Usa http o https.');
      return {key:row.dataset.key,label:label,url:url,emoji:row.querySelector('.catalogEmoji').value.trim()||'🌐'};
    });
    btn.disabled=true;btn.textContent='Guardando…';
    await writeManagedCatalog('paneles',rows);
    ++panelCatalogRequest;panelLinks=rows;renderPanelLinks();closeSheet('panelLinksSheet','panelLinksOverlay');showToast('Paneles guardados.');
  }catch(e){st.textContent='No guardado: '+e.message;showToast('No se pudieron guardar los paneles.','error');}
  finally{btn.disabled=!panelCatalogReady;btn.textContent='Guardar enlaces';}
}
function addAppsCatalogRow(a) {
  a=a||{};var list=document.getElementById('appsCatalogRows');
  var row=document.createElement('div');row.className='managedCatalogRow';
  var other=a.name===OTHER_APP_NAME;
  row.append(catalogRowHeader(row,other?'App personalizada':'Aplicación',list));
  var name=catalogField('Nombre de la app',a.name,'catalogAppName','text','Ej. NUEVA APP');
  if(other)name.querySelector('input').readOnly=true;
  row.append(name);
  if(!other){
    var options=document.createElement('div');options.className='catalogToggles';
    ['MAC','Código'].forEach(function(txt,i){
      var label=document.createElement('label');var check=document.createElement('input');check.type='checkbox';check.className=i?'catalogNeedsCode':'catalogNeedsMac';check.checked=!!(i?a.needsCode:a.needsMac);label.append(check,document.createTextNode('Requiere '+txt));options.append(label);
    });
    row.append(options);
  }else{
    var note=document.createElement('small');note.className='panelLinksEditorIntro';note.textContent='Permite introducir manualmente una app y sus datos.';row.append(note);
  }
  list.append(row);
}
async function openAppsConfigurator() {
  closeSheet('menuSheet','menuOverlay');
  await loadAppsCatalogFromStore(true);
  var list=document.getElementById('appsCatalogRows');list.replaceChildren();APPS.forEach(addAppsCatalogRow);
  document.getElementById('appsCatalogStatus').textContent=appsCatalogReady?(USE_SUPABASE?'Los cambios se sincronizan con tu cuenta.':'Los cambios se guardan en este dispositivo.'):'No disponible. Comprueba la conexión o ejecuta la actualización SQL incluida.';
  document.getElementById('saveAppsCatalogBtn').disabled=!appsCatalogReady;
  openSheet('appsCatalogSheet','appsCatalogOverlay');
}
async function saveAppsCatalogEditor() {
  var btn=document.getElementById('saveAppsCatalogBtn'),st=document.getElementById('appsCatalogStatus');
  try{
    if(!appsCatalogReady)throw new Error('La configuración online no está disponible.');
    var seen=new Set();
    var rows=Array.from(document.querySelectorAll('#appsCatalogRows .managedCatalogRow')).map(function(row,i){
      var name=row.querySelector('.catalogAppName').value.trim();
      if(!name)throw new Error('Escribe el nombre de la app '+(i+1)+'.');
      var key=name.toLocaleLowerCase('es');if(seen.has(key))throw new Error('App duplicada: '+name);seen.add(key);
      var other=name.toUpperCase()===OTHER_APP_NAME;
      return {name:other?OTHER_APP_NAME:name,needsMac:!other && !!row.querySelector('.catalogNeedsMac')?.checked,needsCode:!other && !!row.querySelector('.catalogNeedsCode')?.checked,isOther:other};
    });
    btn.disabled=true;btn.textContent='Guardando…';
    await writeManagedCatalog('apps',rows);
    ++appsCatalogRequest;APPS=normalizeAppsCatalog(rows);closeSheet('appsCatalogSheet','appsCatalogOverlay');showToast('Catálogo de apps guardado.');
  }catch(e){st.textContent='No guardado: '+e.message;showToast('No se pudo guardar el catálogo.','error');}
  finally{btn.disabled=!appsCatalogReady;btn.textContent='Guardar apps';}
}

// ========== FIN PANELES EXTERNOS EDITABLES ==========

// ========== PANEL APP IBO ==========
var IBO_PANEL_URL = 'https://damaplay.top/panelr/m17live/';
function openIboPanel() {
  closeSheet('menuSheet','menuOverlay');
  openPanelLink('ibo');
}
function openIboPanelExternal() {
  openIboPanel();
}

function syncClientQuickFilters() {
  document.querySelectorAll('[data-client-filter]').forEach(function(btn){
    btn.classList.toggle('active', (btn.getAttribute('data-client-filter') || '') === (filterSt || ''));
  });
}

function setClientQuickFilter(st) {
  filterSt = st || '';
  expandedClientCardId = '';
  hasSelectedClientFilter = true;
  syncClientQuickFilters();
  var bar = document.getElementById('activeFilterBar');
  var lbl = document.getElementById('activeFilterLabel');
  if (!filterSt) {
    if (bar) bar.style.display = 'none';
  } else {
    if (bar) bar.style.display = 'flex';
    if (lbl) {
      if (filterSt === 'active_only') lbl.textContent = 'Mostrando: Clientes activos';
      if (filterSt === 'warn') lbl.textContent = 'Mostrando: Caducan pronto';
      if (filterSt === 'exp') lbl.textContent = 'Mostrando: Expirados';
      if (filterSt === 'paypend') lbl.textContent = 'Mostrando: Pendientes de pago';
    }
  }
  renderCards();
}

function toggleClientCardExpanded(id) {
  var value = String(id || '');
  expandedClientCardId = String(expandedClientCardId || '') === value ? '' : value;
  document.querySelectorAll('.clientCard-accordion').forEach(function(card){
    var isOpen = String(card.getAttribute('data-client-id') || '') === String(expandedClientCardId || '');
    card.classList.toggle('expanded', isOpen);
    var summary = card.querySelector('.clientCard-summary');
    var panel = card.querySelector('.clientCard-expand');
    if (summary) summary.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    if (panel) panel.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
  });
  if (expandedClientCardId) {
    var target = null;
    document.querySelectorAll('.clientCard-accordion').forEach(function(card){ if (String(card.getAttribute('data-client-id') || '') === value) target = card; });
    if (target) setTimeout(function(){ target.scrollIntoView({behavior:'smooth', block:'nearest'}); }, 120);
  }
}

function toggleFilters() {
  showFilters = !showFilters;
  document.getElementById('filterPills').style.display = showFilters ? 'flex' : 'none';
  document.getElementById('filterToggleBtn').classList.toggle('active', showFilters);
}
function setPillSvc(el, val) {
  document.querySelectorAll('[data-svc]').forEach(function(p){ p.classList.remove('active'); });
  el.classList.add('active');
  filterSvc = val;
  hasSelectedClientFilter = true;
  var bar = document.getElementById('activeFilterBar');
  var lbl = document.getElementById('activeFilterLabel');
  if (bar && lbl && !filterSt) {
    bar.style.display = 'flex';
    lbl.textContent = val ? ('Mostrando servicio: ' + (val === 'ESPANA' ? 'ESPAÑA' : val)) : 'Mostrando: Todos los clientes';
  }
  renderCards();
}

function resetClientView() {
  filterSt = '';
  filterSvc = '';
  hasSelectedClientFilter = false;
  document.querySelectorAll('[data-svc]').forEach(function(p){ p.classList.remove('active'); });
  var allPill = document.querySelector('[data-svc=""]');
  if (allPill) allPill.classList.add('active');
  var bar = document.getElementById('activeFilterBar');
  if (bar) bar.style.display = 'none';
  var searchBox = document.getElementById('searchBox');
  if (searchBox) searchBox.value = '';
  renderCards();
}


// ========== AVISOS AUTOMATICOS ==========
function getAutoAlertItems() {
  var soonNoNotice = (clients || []).filter(function(c){ return getStatus(c.expiry)==='warn' && !clientHasRenewalNotice(c); });
  var pendingPay = (clients || []).filter(function(c){ return clientHasPendingPayment(c); });
  var noAnswer = (clients || []).filter(function(c){ return clientHasUnansweredRenewalNotice(c); });
  var expired = (clients || []).filter(function(c){ return getStatus(c.expiry)==='exp'; });
  var noRenewExpired = (clients || []).filter(function(c){ return normalizeClientTags(c.tags).map(function(t){return t.toLowerCase();}).indexOf('no contesta al renovar') >= 0; });

  return [
    {icon:'⏰', title:'Caducan pronto sin aviso', count:soonNoNotice.length, text:'Clientes que caducan pronto y todavía no están marcados como avisados.', filter:'warn_no_advised'},
    {icon:'💸', title:'Pagos pendientes', count:pendingPay.length, text:'Clientes con importes pendientes de cobrar.', filter:'paypend'},
    {icon:'👀', title:'Avisados sin contestar', count:noAnswer.length, text:'Clientes avisados que todavía no han contestado.', filter:'noanswer'},
    {icon:'⚠️', title:'Clientes caducados', count:expired.length, text:'Clientes que ya han pasado la fecha de expiración.', filter:'exp'},
    {icon:'📵', title:'No contesta al renovar', count:noRenewExpired.length, text:'Clientes marcados porque no suelen contestar al renovar.', filter:'tag_no_contesta_renovar'}
  ];
}

function renderAutoAlertCards(items, onlyWithCount) {
  var visible = onlyWithCount ? items.filter(function(it){ return it.count > 0; }) : items;
  if (!visible.length && onlyWithCount) {
    return '<div class="emptyMini">Todo al día. No hay avisos importantes ahora mismo.</div>';
  }
  return '<div class="autoAlertsGrid">' + visible.map(function(it){
    return '<button class="autoAlertCard" onclick="quickFilter(&quot;'+it.filter+'&quot;)">' +
      '<span class="autoAlertIcon">'+it.icon+'</span>' +
      '<span class="autoAlertText"><strong>'+it.title+'</strong><small>'+it.text+'</small></span>' +
      '<span class="autoAlertCount">'+it.count+'</span>' +
    '</button>';
  }).join('') + '</div>';
}

function renderAutoAlerts() {
  var box = document.getElementById('autoAlerts');
  if (!box) return;
  var items = getAutoAlertItems();
  box.style.display = 'block';
  box.innerHTML = '<div class="autoAlertsTitle">🔔 Avisos automáticos</div>' + renderAutoAlertCards(items, true);
}

function openAlertsPanel() {
  closeSheet('menuSheet','menuOverlay');
  renderAlertsPanelContent();
  openSheet('alertsSheet','alertsOverlay');
}

function renderAlertsPanelContent() {
  var box = document.getElementById('alertsPanelContent');
  if (!box) return;
  box.innerHTML = renderAutoAlertCards(getAutoAlertItems(), false) +
    '<div class="emptyMini" style="margin-top:10px">Aunque un contador esté a 0, el aviso quedará preparado para cuando aparezcan clientes en ese estado.</div>';
}
// ========== FIN AVISOS AUTOMATICOS ==========


function quickFilter(st) {
  filterSt = st;
  hasSelectedClientFilter = true;
  var bar = document.getElementById('activeFilterBar');
  var lbl = document.getElementById('activeFilterLabel');
  var inClientsView = document.getElementById('mainScroll') && document.getElementById('mainScroll').classList.contains('clientsViewActive');
  if (bar) bar.style.display = (!st && inClientsView) ? 'none' : 'flex';
  if (lbl) {
    if (!st) lbl.textContent = 'Mostrando: Todos los clientes';
    if (st === 'active_only') lbl.textContent = 'Mostrando: Clientes activos';
    if (st === 'ok') lbl.textContent = 'Mostrando: Clientes activos';
    if (st === 'warn') lbl.textContent = 'Mostrando: Expiran pronto (menos de 15 dias)';
    if (st === 'exp') lbl.textContent = 'Mostrando: Expirados';
    if (st === 'paypend') lbl.textContent = 'Mostrando: Pendientes de pago';
    if (st === 'advised') lbl.textContent = 'Mostrando: Clientes avisados';
    if (st === 'answered') lbl.textContent = 'Mostrando: Avisados que han contestado';
    if (st === 'noanswer') lbl.textContent = 'Mostrando: Avisados sin contestar';
    if (st === 'warn_no_advised') lbl.textContent = 'Mostrando: Expiran pronto sin aviso enviado';
    if (st === 'tag_no_contesta_renovar') lbl.textContent = 'Mostrando: No contesta al renovar';
    if (st === 'attention') lbl.textContent = 'Mostrando: Requieren atención';
  }
  syncClientQuickFilters();
  renderCards();
  document.getElementById('mainScroll').scrollTo({top: 200, behavior: 'smooth'});
}

function updateStats() {
  document.getElementById('stTotal').textContent = clients.length;
  document.getElementById('stActive').textContent = clients.filter(function(c){ var s=getStatus(c.expiry); return s==='ok'||s==='warn'; }).length;
  document.getElementById('stSoon').textContent = clients.filter(function(c){ return getStatus(c.expiry)==='warn'; }).length;
  document.getElementById('stExp').textContent = clients.filter(function(c){ return getStatus(c.expiry)==='exp'; }).length;
  var pendingEl = document.getElementById('stPendingPay');
  if (pendingEl) pendingEl.textContent = clients.filter(function(c){ return clientHasPendingPayment(c); }).length;
  var advisedEl = document.getElementById('stAdvised');
  if (advisedEl) advisedEl.textContent = clients.filter(function(c){ return clientHasRenewalNotice(c); }).length;
  var answeredEl = document.getElementById('stAnswered');
  if (answeredEl) answeredEl.textContent = clients.filter(function(c){ return clientHasAnsweredRenewalNotice(c); }).length;
  var noAnswerEl = document.getElementById('stNoAnswer');
  if (noAnswerEl) noAnswerEl.textContent = clients.filter(function(c){ return clientHasUnansweredRenewalNotice(c); }).length;
  updateBackupReminder();
  updateHomeMiniPanel();
}

function copyText(txt, btn) {
  var fallback = function() {
    var ta = document.createElement('textarea');
    ta.value = txt; ta.style.position='fixed'; ta.style.opacity='0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    try { document.execCommand('copy'); } catch(e) {}
    document.body.removeChild(ta);
  };
  if (navigator.clipboard) { navigator.clipboard.writeText(txt).catch(fallback); } else { fallback(); }
  btn.textContent = 'Copiado!'; btn.classList.add('done');
  setTimeout(function(){ btn.textContent = 'Copiar'; btn.classList.remove('done'); }, 1800);
}

function formatMacInput(input) {
  // Algunas aplicaciones muestran como "MAC" identificadores alfanumericos
  // que no siguen el formato hexadecimal tradicional. No modificamos el valor
  // para que escribir y pegar conserve exactamente todos sus caracteres.
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('autocapitalize', 'none');
  input.setAttribute('spellcheck', 'false');
}

function renderCards() {
  var searchBox = document.getElementById('searchBox');
  var search = searchBox ? searchBox.value.toLowerCase().trim() : '';
  var container = document.getElementById('cardsContainer');
  var empty = document.getElementById('emptyState');
  if (!hasSelectedClientFilter && !search) {
    if (container) container.innerHTML = '';
    if (empty) empty.style.display = 'none';
    var hiddenResults = document.getElementById('homeResultsBlock');
    if (hiddenResults) hiddenResults.style.display = 'none';
    return;
  }
  if (search) hasSelectedClientFilter = true;
  var resultsBlock = document.getElementById('homeResultsBlock');
  if (resultsBlock) resultsBlock.style.display = 'block';
  var filtered = clients.filter(function(c) {
    var tagText = normalizeClientTags(c.tags).join(' ').toLowerCase();
    var appsText = (c.apps || []).map(function(a){ return [a.name,a.customName,a.mac,a.code].filter(Boolean).join(' '); }).join(' ').toLowerCase();
    var ms = !search || c.name.toLowerCase().indexOf(search)>=0 || (c.clientCode||'').toLowerCase().indexOf(search)>=0 || (c.user||'').toLowerCase().indexOf(search)>=0 || (c.phone||'').toLowerCase().indexOf(search)>=0 || tagText.indexOf(search)>=0 || appsText.indexOf(search)>=0;
    var mv = !filterSvc || c.service===filterSvc;
    var mt = !filterSt || (filterSt==='attention' ? (typeof clientAttentionReasons === 'function' && clientAttentionReasons(c).length > 0) : (filterSt==='paypend' ? clientHasPendingPayment(c) : (filterSt==='advised' ? clientHasRenewalNotice(c) : (filterSt==='answered' ? clientHasAnsweredRenewalNotice(c) : (filterSt==='noanswer' ? clientHasUnansweredRenewalNotice(c) : (filterSt==='warn_no_advised' ? (getStatus(c.expiry)==='warn' && !clientHasRenewalNotice(c)) : (filterSt==='tag_no_contesta_renovar' ? (normalizeClientTags(c.tags).map(function(t){return t.toLowerCase();}).indexOf('no contesta al renovar')>=0) : (filterSt==='active_only' ? getStatus(c.expiry)==='ok' : (filterSt==='ok' ? (getStatus(c.expiry)==='ok'||getStatus(c.expiry)==='warn') : getStatus(c.expiry)===filterSt)))))))));
    var mtag = !activeTagFilter || normalizeClientTags(c.tags).indexOf(activeTagFilter) >= 0;
    return ms && mv && mt && mtag;
  });
  filtered = sortClientsByExpiryAsc(filtered);
  if (container) container.innerHTML = '';
  var count = document.getElementById('clientsListCount');
  if (count) count.textContent = filtered.length;
  if (empty) {
    empty.style.display = filtered.length ? 'none' : 'block';
    if (!filtered.length) empty.innerHTML = '<div class="ico">&#128250;</div><div>No hay clientes para este filtro</div>';
  }
  filtered.forEach(function(c) {
    var mainApp = getClientMainApp(c);
    var svcLabel = c.service === 'ESPANA' ? 'ESPAÑA' : (c.service || 'TODO');
    var cardStatus = getStatus(c.expiry);
    var visualState = clientHasPendingPayment(c) ? 'pending' : (cardStatus === 'exp' ? 'expired' : (cardStatus === 'warn' ? 'warning' : 'active'));
    var summaryStatusHtml = cardStatus === 'exp' ? '<span class="badge badgeExp">Expirado</span>' : (cardStatus === 'warn' ? '<span class="badge badgeWarn">Caduca pronto</span>' : '<span class="badge badgeOk">Activo</span>');
    var isExpanded = String(expandedClientCardId || '') === String(c.id);
    var div = document.createElement('article');
    div.className = 'clientCard clientCard-accordion clientCard-c-' + visualState + (isExpanded ? ' expanded' : '');
    div.setAttribute('data-client-id', c.id);
    div.innerHTML =
      '<button type="button" class="clientCard-summary" data-id="'+esc(c.id)+'" aria-expanded="'+(isExpanded?'true':'false')+'" onclick="toggleClientCardExpanded(this.dataset.id)">' +
        '<span class="clientCard-summaryInfo">' +
          '<strong class="clientCard-name">' + esc(c.name) + '</strong>' +
          '<small class="clientCard-app">' + esc(mainApp) + '</small>' + connectionBadgeHtml(c.connections) +
        '</span>' +
        '<span class="clientCard-summaryStatus">' +
          summaryStatusHtml +
          (clientHasPendingPayment(c) ? '<span class="badge badgePayPending">Pago pendiente</span>' : '') +
        '</span>' +
        '<span class="clientCard-summaryDate"><span>' + (cardStatus === 'exp' ? 'Caducó ' : 'Caduca ') + formatDate(c.expiry) + '</span><strong>· ' + esc(clientExpiryRemainingText(c.expiry)) + '</strong></span>' +
        '<span class="clientCard-chevron" aria-hidden="true">⌄</span>' +
      '</button>' +
      '<div class="clientCard-idRow">' +
        '<span><small>ID DEL CLIENTE</small><strong>' + esc(c.clientCode || 'Sin asignar') + '</strong></span>' +
        (c.clientCode ? '<button type="button" class="clientIdCopy" data-copy="'+esc(c.clientCode)+'" onclick="copyText(this.dataset.copy,this)" aria-label="Copiar ID del cliente">Copiar ID</button>' : '') +
      '</div>' +
      '<div class="clientCard-expand" aria-hidden="'+(isExpanded?'false':'true')+'">' +
        '<div class="clientCard-detailGrid">' +
          '<div class="clientDetailBlock">' +
            '<span>ID cliente</span>' +
            '<div><strong>' + esc(c.clientCode||'-') + '</strong>' + (c.clientCode ? '<button class="btnCopy" data-copy="'+esc(c.clientCode)+'" onclick="copyText(this.dataset.copy,this)" aria-label="Copiar ID del cliente">Copiar</button>' : '') + '</div>' +
          '</div>' +
          '<div class="clientDetailBlock">' +
            '<span>Usuario</span>' +
            '<div><strong>' + esc(c.user||'-') + '</strong>' + (c.user ? '<button class="btnCopy" data-copy="'+esc(c.user)+'" onclick="copyText(this.dataset.copy,this)" aria-label="Copiar usuario">Copiar</button>' : '') + '</div>' +
          '</div>' +
          '<div class="clientDetailBlock">' +
            '<span>Clave</span>' +
            '<div><strong class="pass">' + esc(c.pass||'-') + '</strong>' + (c.pass ? '<button class="btnCopy" data-copy="'+esc(c.pass)+'" onclick="copyText(this.dataset.copy,this)" aria-label="Copiar clave">Copiar</button>' : '') + '</div>' +
          '</div>' +
          '<div class="clientDetailBlock">' +
            '<span>Teléfono</span>' +
            '<div><strong>' + esc(c.phone||'-') + '</strong>' + (c.phone ? '<button class="btnCopy" data-copy="'+esc(c.phone)+'" onclick="copyText(this.dataset.copy,this)" aria-label="Copiar teléfono">Copiar</button>' : '') + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="clientCard-secondaryMeta">' +
          '<span class="clientServiceMini">' + esc(svcLabel) + '</span>' +
          (clientHasRenewalNotice(c) ? '<span class="clientCommTag advised">Avisado</span>' : '<span class="clientCommTag neutral">Sin avisar</span>') +
          (clientHasAnsweredRenewalNotice(c) ? '<span class="clientCommTag answered">Contestado</span>' : (clientHasUnansweredRenewalNotice(c) ? '<span class="clientCommTag unanswered">Sin contestar</span>' : '')) +
          renewalReplyBadgeHtml(c) +
        '</div>' +
        clientTagsHtml(c) +
        renewalNoticeHtml(c, 'card') +
        pendingPaymentNoticeHtml(c, 'card') +
        '<div class="clientCard-actions clientCard-actions-accordion">' +
          '<button class="act-history" style="grid-column:1 / -1" data-id="'+esc(c.id)+'" onclick="viewClient(this.dataset.id)">&#128337; Ver ficha e historial</button>' +
          '<button class="act-edit" data-id="'+esc(c.id)+'" onclick="editClient(this.dataset.id)">&#9998; Editar</button>' +
          '<button class="act-renew" data-id="'+esc(c.id)+'" onclick="openRenew(this.dataset.id)">&#8635; Renovar</button>' +
          '<button class="act-msg" data-id="'+esc(c.id)+'" onclick="openClientMessages(this.dataset.id)">&#128172; Msg</button>' +
          '<button class="act-more" data-id="'+esc(c.id)+'" onclick="openClientMoreActions(this.dataset.id)">&#8942; Más</button>' +
        '</div>' +
      '</div>';
    if (container) container.appendChild(div);
  });
  syncClientQuickFilters();
  updateStats();
}

var clientAppOptions=[];
var clientAppDraft=Object.create(null);
function normalizeConnections(value) {
  var n=Number(value);return n===2||n===3?n:1;
}
function connectionScreens(n) {
  return '<span class="connectionScreens" aria-hidden="true">'+Array.from({length:normalizeConnections(n)},function(){return '<i class="connectionScreen"></i>';}).join('')+'</span>';
}
function connectionBadgeHtml(value) {
  var n=normalizeConnections(value);
  return '<span class="connectionBadge connections-'+n+'">'+connectionScreens(n)+'<span>'+n+(n===1?' conexión':' conexiones')+'</span></span>';
}
function setClientConnections(value) {
  var n=normalizeConnections(value);
  document.getElementById('fConnections').value=n;
  var box=document.getElementById('connectionSelector');
  box.innerHTML=[1,2,3].map(function(i){
    return '<button type="button" class="connectionOption'+(i===n?' selected':'')+'" aria-pressed="'+(i===n)+'" onclick="setClientConnections('+i+')">'+connectionScreens(i)+'<strong>'+i+'</strong><small>'+(i===1?'conexión':'conexiones')+'</small></button>';
  }).join('');
}
function appFieldKey(name){return Array.from(name).map(function(c){return c.codePointAt(0).toString(16);}).join('_');}
function formAppDefinition(name){return clientAppOptions.find(function(a){return a.name===name;});}
function resetOtherAppForm(){
  document.getElementById('fOtraApp').value='';
  document.getElementById('fOtraHasMac').value='no';
  document.getElementById('fOtraHasCode').value='no';
  renderOtraExtras();
}
function buildAppsGrid(existing) {
  existing=Array.isArray(existing)?existing:[];
  clientAppOptions=APPS.map(function(a){return Object.assign({},a);});
  clientAppDraft=Object.create(null);
  selectedApps=[];
  existing.forEach(function(a){
    if(!a||!a.name)return;
    if(!selectedApps.includes(a.name))selectedApps.push(a.name);
    clientAppDraft[a.name]=Object.assign({},a);
    var def=formAppDefinition(a.name);
    if(!def){
      def={name:a.name,needsMac:!!a.mac,needsCode:!!a.code,isOther:a.name===OTHER_APP_NAME,retired:true};
      clientAppOptions.push(def);
    }
    if(!def.isOther){def.needsMac=def.needsMac||!!a.mac;def.needsCode=def.needsCode||!!a.code;}
  });
  renderAppsGrid();
}
function renderAppsGrid(){
  var grid=document.getElementById('appsGrid');grid.replaceChildren();
  if(!clientAppOptions.length){
    var note=document.createElement('p');note.className='panelLinksEditorIntro';note.textContent='No hay apps disponibles. Añade una desde Menú → Configurador de apps.';grid.append(note);
  }
  clientAppOptions.forEach(function(app){
    var chip=document.createElement('button');chip.type='button';chip.className='appChip';chip.dataset.app=app.name;
    var selected=selectedApps.includes(app.name);
    chip.classList.toggle('selected',selected);chip.setAttribute('aria-pressed',String(selected));
    chip.textContent=app.name+(app.needsMac||app.needsCode?' *':'')+(app.retired?' · retirada':'');
    if(selected && selectedApps[0]===app.name)chip.textContent+=' · Principal';
    chip.onclick=function(){
      captureMacCodeDraft();
      var idx=selectedApps.indexOf(app.name);
      if(idx<0)selectedApps.push(app.name);else selectedApps.splice(idx,1);
      renderAppsGrid();updateAppRequirements();
    };
    grid.append(chip);
  });
}
function captureMacCodeDraft(){
  selectedApps.forEach(function(n){
    var v=clientAppDraft[n]||(clientAppDraft[n]={name:n}),k=appFieldKey(n);
    var mac=document.getElementById('mac_'+k),code=document.getElementById('code_'+k);
    if(mac)v.mac=mac.value;if(code)v.code=code.value;
  });
}
function updateAppRequirements(){
  var note=document.getElementById('appNote'),box=document.getElementById('macCodeBox');
  var req=selectedApps.map(formAppDefinition).filter(function(a){return a&&!a.isOther&&(a.needsMac||a.needsCode);});
  note.style.display=req.length?'block':'none';
  note.textContent=req.map(function(a){return a.name+' requiere '+[a.needsMac?'MAC':'',a.needsCode?'código':''].filter(Boolean).join(' y ');}).join(' • ');
  box.style.display=req.length?'block':'none';
  renderMacCodeForms();
  document.getElementById('otraAppBox').style.display=selectedApps.includes(OTHER_APP_NAME)?'block':'none';
}
function renderMacCodeForms(){
  var box=document.getElementById('macCodeBox');box.replaceChildren();
  selectedApps.forEach(function(n){
    var app=formAppDefinition(n);
    if(!app||app.isOther||(!app.needsMac&&!app.needsCode))return;
    var prev=clientAppDraft[n]||{},k=appFieldKey(n);
    var row=document.createElement('div');row.className=app.needsMac&&app.needsCode?'formRow2':'';
    [['mac','MAC',app.needsMac],['code','Código',app.needsCode]].forEach(function(d){
      if(!d[2])return;
      var group=document.createElement('div');group.className='formGroup';
      var label=document.createElement('label');label.textContent=d[1]+' de '+n+' *';
      var input=document.createElement('input');input.type='text';input.id=d[0]+'_'+k;label.htmlFor=input.id;input.value=prev[d[0]]||'';
      input.placeholder=d[0]==='mac'?'MAC o identificador de la app':'Código';
      if(d[0]==='mac'){input.maxLength=40;formatMacInput(input);}
      group.append(label,input);row.append(group);
    });
    box.append(row);
  });
}
function serializeClientAppForm(){
  captureMacCodeDraft();
  return selectedApps.map(function(n){
    var def=formAppDefinition(n),obj=Object.assign({},clientAppDraft[n]||{},{name:n});
    if(n===OTHER_APP_NAME){
      obj.customName=document.getElementById('fOtraApp').value.trim();
      if(!obj.customName)throw new Error('Especifica el nombre de la app.');
      delete obj.mac;delete obj.code;
      if(document.getElementById('fOtraHasMac').value==='si'&&document.getElementById('fOtraMac'))obj.mac=document.getElementById('fOtraMac').value.trim();
      if(document.getElementById('fOtraHasCode').value==='si'&&document.getElementById('fOtraCode'))obj.code=document.getElementById('fOtraCode').value.trim();
    }else{
      if(def&&def.needsMac){obj.mac=String(obj.mac||'').trim();if(!obj.mac)throw new Error('MAC de '+n+' es obligatoria.');}
      if(def&&def.needsCode){obj.code=String(obj.code||'').trim();if(!obj.code)throw new Error('Código de '+n+' es obligatorio.');}
    }
    return obj;
  });
}

function renderOtraExtras() {
  var hasMac = document.getElementById('fOtraHasMac').value==='si';
  var hasCode = document.getElementById('fOtraHasCode').value==='si';
  var box = document.getElementById('otraExtrasBox');
  var oldMac = document.getElementById('fOtraMac');
  var oldCode = document.getElementById('fOtraCode');
  var previousMac = oldMac ? oldMac.value : '';
  var previousCode = oldCode ? oldCode.value : '';
  box.innerHTML = '';
  if (hasMac||hasCode) {
    var row = document.createElement('div'); row.className='formRow2';
    if (hasMac) row.innerHTML += '<div class="formGroup"><label>MAC</label><input type="text" id="fOtraMac" placeholder="MAC o identificador de la app" maxlength="40"/></div>';
    if (hasCode) row.innerHTML += '<div class="formGroup"><label>Codigo</label><input type="text" id="fOtraCode" placeholder="Codigo"/></div>';
    box.appendChild(row);
    if (hasMac && document.getElementById('fOtraMac')) { document.getElementById('fOtraMac').value=previousMac; formatMacInput(document.getElementById('fOtraMac')); }
    if (hasCode && document.getElementById('fOtraCode')) document.getElementById('fOtraCode').value=previousCode;
  }
}

function openNewClient() {
  document.getElementById('editId').value='';
  document.getElementById('clientSheetTitle').textContent='Nuevo Cliente';
  document.getElementById('fName').value='';
  document.getElementById('fClientCode').value='';
  document.getElementById('fUser').value='';
  document.getElementById('fPass').value='';
  var phoneEl=document.getElementById('fPhone'); if(phoneEl) phoneEl.value='';
  document.getElementById('fExpiry').value='';
  document.getElementById('fService').value='TODO';
  document.getElementById('fNotes').value='';
  renderClientTagsInput([]);
  var initialBox = document.getElementById('initialPaymentBox');
  var savePendingBtn = document.getElementById('saveClientPendingBtn');
  if (initialBox) initialBox.style.display = 'block';
  if (savePendingBtn) savePendingBtn.style.display = 'block';
  if (document.getElementById('fInitialAmount')) { document.getElementById('fInitialAmount').value=''; document.getElementById('fInitialAmount').style.borderColor=''; }
  if (document.getElementById('fInitialPaymentMethod')) document.getElementById('fInitialPaymentMethod').value='Bizum';
  if (document.getElementById('fInitialPaymentNotes')) document.getElementById('fInitialPaymentNotes').value='';
  document.getElementById('formError').style.display='none';
  setClientConnections(1);
  resetOtherAppForm();
  buildAppsGrid([]); updateAppRequirements();
  openSheet('clientSheet','clientOverlay');
}


function editClientFromView(id) {
  closeSheet('viewSheet','viewOverlay');
  setTimeout(function(){
    editClient(id);
  }, 260);
}

function editClient(id) {
  var c = clients.find(function(x){ return x.id===id; });
  if (!c) return;
  document.getElementById('editId').value=id;
  document.getElementById('clientSheetTitle').textContent='Editar Cliente';
  document.getElementById('fName').value=c.name;
  document.getElementById('fClientCode').value=c.clientCode||'';
  document.getElementById('fUser').value=c.user||'';
  document.getElementById('fPass').value=c.pass||'';
  var phoneEl=document.getElementById('fPhone'); if(phoneEl) phoneEl.value=c.phone||'';
  document.getElementById('fExpiry').value=c.expiry||'';
  document.getElementById('fService').value=c.service||'TODO';
  document.getElementById('fNotes').value=c.notes||'';
  renderClientTagsInput(c.tags||[]);
  var initialBox = document.getElementById('initialPaymentBox');
  var savePendingBtn = document.getElementById('saveClientPendingBtn');
  if (initialBox) initialBox.style.display = 'none';
  if (savePendingBtn) savePendingBtn.style.display = 'none';
  if (document.getElementById('fInitialAmount')) document.getElementById('fInitialAmount').value='';
  if (document.getElementById('fInitialPaymentNotes')) document.getElementById('fInitialPaymentNotes').value='';
  document.getElementById('formError').style.display='none';
  setClientConnections(c.connections);
  resetOtherAppForm();
  buildAppsGrid(c.apps || []);
  updateAppRequirements();
  var otra=(c.apps||[]).find(function(a){return a.name===OTHER_APP_NAME;});
  if (otra) {
    document.getElementById('fOtraApp').value=otra.customName||'';
    document.getElementById('fOtraHasMac').value=otra.mac?'si':'no';
    document.getElementById('fOtraHasCode').value=otra.code?'si':'no';
    renderOtraExtras();
    if(otra.mac && document.getElementById('fOtraMac')) document.getElementById('fOtraMac').value=otra.mac;
    if(otra.code && document.getElementById('fOtraCode')) document.getElementById('fOtraCode').value=otra.code;
  }
  openSheet('clientSheet','clientOverlay');
}

async function saveClient(markInitialPending) {
  markInitialPending = !!markInitialPending;
  var errEl = document.getElementById('formError');
  errEl.style.display='none';
  var name=document.getElementById('fName').value.trim();
  var clientCode=document.getElementById('fClientCode').value.trim();
  var user=document.getElementById('fUser').value.trim();
  var pass=document.getElementById('fPass').value.trim();
  var phoneEl=document.getElementById('fPhone');
  var phone=phoneEl?cleanPhone(phoneEl.value):'';
  var expiry=document.getElementById('fExpiry').value;
  var service=document.getElementById('fService').value;
  var notes=document.getElementById('fNotes').value.trim();
  var tags=getSelectedClientTags();
  var id=document.getElementById('editId').value;
  var creatingNew = !id;
  var initialAmountEl = document.getElementById('fInitialAmount');
  var initialMethodEl = document.getElementById('fInitialPaymentMethod');
  var initialNotesEl = document.getElementById('fInitialPaymentNotes');
  var initialAmount = creatingNew ? parseEuroAmount(initialAmountEl ? initialAmountEl.value : '') : 0;
  if (creatingNew && isNaN(initialAmount)) {
    errEl.textContent='Importe inicial no valido. Ejemplo: 25 o 25,00';
    errEl.style.display='block';
    if (initialAmountEl) { initialAmountEl.style.borderColor='var(--red)'; initialAmountEl.focus(); }
    return;
  }
  if(!name){errEl.textContent='El nombre es obligatorio.';errEl.style.display='block';return;}
  if(!user){errEl.textContent='El usuario es obligatorio.';errEl.style.display='block';return;}
  if(!pass){errEl.textContent='La contrasena es obligatoria.';errEl.style.display='block';return;}
  if(!expiry){errEl.textContent='La fecha de expiracion es obligatoria.';errEl.style.display='block';return;}
  if(selectedApps.length===0){errEl.textContent='Selecciona al menos una app.';errEl.style.display='block';return;}
  var appsData;
  try { appsData = serializeClientAppForm(); }
  catch(e) {errEl.textContent=e.message;errEl.style.display='block';return;}
  try {
    var existingClient = id ? clients.find(function(x){ return x.id === id; }) : null;
    var clientObj = {
      id:id||'',
      clientCode:clientCode,
      name:name,
      user:user,
      pass:pass,
      phone:phone,
      expiry:expiry,
      service:service,
      connections:normalizeConnections(document.getElementById("fConnections").value),
      notes:notes,
      tags:tags,
      apps:appsData,
      createdAt: existingClient && existingClient.createdAt ? existingClient.createdAt : new Date().toISOString(),
      avisoRenovacionEnviado: existingClient ? !!existingClient.avisoRenovacionEnviado : false,
      avisoRenovacionFecha: existingClient ? existingClient.avisoRenovacionFecha : null,
      avisoRenovacionExpiracion: existingClient ? existingClient.avisoRenovacionExpiracion : null,
      avisoRenovacionContestado: existingClient ? !!existingClient.avisoRenovacionContestado : false,
      avisoRenovacionContestadoFecha: existingClient ? existingClient.avisoRenovacionContestadoFecha : null,
      avisoRenovacionContestadoExpiracion: existingClient ? existingClient.avisoRenovacionContestadoExpiracion : null,
      avisoRenovacionRespuesta: existingClient ? existingClient.avisoRenovacionRespuesta : null
    };
    if (existingClient && existingClient.expiry !== expiry) {
      clientObj.avisoRenovacionEnviado = false;
      clientObj.avisoRenovacionFecha = null;
      clientObj.avisoRenovacionExpiracion = null;
      clientObj.avisoRenovacionContestado = false;
      clientObj.avisoRenovacionContestadoFecha = null;
      clientObj.avisoRenovacionContestadoExpiracion = null;
    }
    var saved = await saveClientToStore(clientObj);
    if(id){
      var idx=clients.findIndex(function(x){return x.id===id;});
      if(idx>=0) clients[idx]=saved; else clients.unshift(saved);
    } else {
      clients.unshift(saved);
    }

    var paymentMessage = '';
    if (id && existingClient && String(existingClient.name || '').trim() !== String(saved.name || '').trim()) {
      try {
        await syncRenewalClientNameForClient(saved.id, saved.name);
      } catch(syncErr) {
        console.warn('No se pudo sincronizar el nombre en renovaciones:', syncErr);
        paymentMessage += ' Nombre cambiado, pero algunas renovaciones antiguas podrían tardar en sincronizar.';
      }
    }

    if (creatingNew && (markInitialPending || Number(initialAmount || 0) > 0)) {
      try {
        var initialItem = await saveRenewalToStore({
          clientId: saved.id,
          clientName: saved.name,
          previousExpiry: '',
          newExpiry: saved.expiry || '',
          months: 0,
          amount: Number(initialAmount || 0),
          paymentMethod: markInitialPending ? 'Pendiente' : (initialMethodEl ? initialMethodEl.value : 'Bizum'),
          paymentStatus: markInitialPending ? 'pendiente' : 'pagado',
          paymentPaidAt: markInitialPending ? '' : new Date().toISOString(),
          notes: initialNotesEl ? initialNotesEl.value.trim() : ''
        });
        if (!renewals.find(function(r){ return r.id === initialItem.id; })) renewals.unshift(initialItem);
        paymentMessage = markInitialPending ? ' Pago pendiente registrado.' : ' Pago registrado: ' + euro(initialAmount);
      } catch(payErr) {
        console.error(payErr);
        paymentMessage = ' Cliente guardado, pero el pago inicial no se pudo registrar. Revisa SQL renovaciones.';
      }
    }

    saveData(); closeSheet('clientSheet','clientOverlay'); renderCards();
    if (typeof showToast === 'function') showToast('Cliente guardado.' + paymentMessage, paymentMessage.indexOf('no se pudo') >= 0 ? 'error' : undefined);
  } catch(ex) {
    errEl.textContent='Error al guardar: '+ex.message;
    errEl.style.display='block';
  }
}

function premiumExpiryText(c) {
  var d = getDaysLeft(c && c.expiry);
  if (isNaN(d)) return 'Sin fecha';
  if (d < 0) return 'Caducó hace ' + Math.abs(d) + ' día(s)';
  if (d === 0) return 'Caduca hoy';
  if (d <= 15) return 'Quedan ' + d + ' día(s)';
  return 'Activo · quedan ' + d + ' día(s)';
}


function premiumDataCard(label, value, copyValue, accent) {
  value = value || '-';
  return '<div class="premiumDataCard '+(accent || '')+'">' +
    '<div class="premiumDataLabel">'+esc(label)+'</div>' +
    '<div class="premiumDataValue">'+esc(value)+'</div>' +
    (copyValue ? '<button class="btnCopy premiumCopy" data-copy="'+esc(copyValue)+'" onclick="copyText(this.dataset.copy,this)">Copiar</button>' : '') +
  '</div>';
}

function viewClient(id) {
  var c=clients.find(function(x){return x.id===id;});
  if(!c) return;

  document.getElementById('viewSheetTitle').textContent='Ficha cliente';
  var svcLabel = c.service === 'ESPANA' ? 'ESPAÑA' : esc(c.service);
  var status = getStatus(c.expiry);
  var heroClass = status === 'exp' ? 'expired' : (status === 'warn' ? 'warning' : 'active');
  var tags = normalizeClientTags(c.tags);
  var mainApp = getClientMainApp(c);

  var html='';
  html+='<div class="premiumClientHero '+heroClass+'">';
  html+=  '<div class="premiumHeroTop">';
  html+=    '<div class="premiumAvatar">'+esc(avatarLetter(c.name))+'</div>';
  html+=    '<div class="premiumHeroInfo">';
  html+=      '<div class="premiumClientName">'+esc(c.name)+'</div>';
  html+=      '<div class="premiumClientSub">'+esc(mainApp || '-')+'</div>';
  html+=    '</div>';
  html+=  '</div>';
  html+=  '<div class="premiumHeroBadges">';
  html+=    '<span class="badge '+(c.service==='TODO'?'badgeTodo':'badgeEs')+'">'+svcLabel+'</span>';
  html+=    statusBadge(c.expiry) + connectionBadgeHtml(c.connections);
  html+=    (clientHasPendingPayment(c)?' <span class="badge badgePayPending">Pago pendiente</span>':'');
  html+=    (clientHasRenewalNotice(c)?' <span class="badge badgeAdvised">Avisado</span>':'');
  html+=    renewalReplyBadgeHtml(c);
  html+=  '</div>';
  html+=  '<div class="premiumExpiryLine"><span>Expira</span><strong>'+formatDate(c.expiry)+'</strong><small>'+esc(premiumExpiryText(c))+'</small></div>';
  html+='</div>';

  html+='<div class="premiumActionRow">';
  html+=  '<button class="primary" data-id="'+esc(c.id)+'" onclick="openRenew(this.dataset.id)">&#8635; Renovar</button>';
  html+=  '<button data-id="'+esc(c.id)+'" onclick="editClientFromView(this.dataset.id)">&#9998; Editar</button>';
  html+=  '<button data-id="'+esc(c.id)+'" onclick="openClientMessages(this.dataset.id)">&#128203; Msg</button>';
  html+='</div>';

  html+=renewalNoticeHtml(c, 'view');
  html+=pendingPaymentNoticeHtml(c, 'view');

  html+='<div class="premiumSectionTitle">Datos de acceso</div>';
  html+='<div class="premiumDataGrid">';
  html+=premiumDataCard('ID del cliente', c.clientCode || 'Sin asignar', c.clientCode || '', 'green');
  html+=premiumDataCard('Usuario', c.user || '-', c.user || '', 'cyan');
  html+=premiumDataCard('Contraseña', c.pass || '-', c.pass || '', '');
  if(c.phone) html+=premiumDataCard('Teléfono', c.phone, c.phone, 'green');
  html+=premiumDataCard('Servicio', c.service === 'ESPANA' ? 'ESPAÑA' : (c.service || '-'), '', '');
  html+='</div>';

  html+='<div class="premiumSectionTitle">Apps instaladas</div>';
  if ((c.apps || []).length) {
    html+='<div class="premiumAppsList">';
    (c.apps||[]).forEach(function(a,i){
      html+='<div class="premiumAppCard '+(i===0?'main':'')+'">';
      html+=  '<div class="premiumAppTop"><strong>'+esc(a.customName || a.name || '-')+'</strong>'+(i===0?'<span>Principal</span>':'')+'</div>';
      if(a.customName && a.name) html+='<div class="premiumAppMeta">'+esc(a.name)+'</div>';
      if(a.mac) html+='<div class="premiumCodeLine"><span>MAC</span><code>'+esc(a.mac)+'</code><button class="btnCopy" data-copy="'+esc(a.mac)+'" onclick="copyText(this.dataset.copy,this)">Copiar</button></div>';
      if(a.code) html+='<div class="premiumCodeLine"><span>Código</span><code>'+esc(a.code)+'</code><button class="btnCopy" data-copy="'+esc(a.code)+'" onclick="copyText(this.dataset.copy,this)">Copiar</button></div>';
      html+='</div>';
    });
    html+='</div>';
  } else {
    html+='<div class="emptyMini">No hay apps registradas.</div>';
  }

  if(c.notes) {
    html+='<div class="premiumSectionTitle">Notas</div>';
    html+='<div class="premiumNotes">'+esc(c.notes)+'</div>';
  }

  html+=clientRenewalsHtml(c);
  document.getElementById('viewSheetBody').innerHTML=html;
  openSheet('viewSheet','viewOverlay');
}



// ========== PLANTILLAS EDITABLES DE MENSAJES ==========
var MESSAGE_TEMPLATE_STORAGE_KEY = 'm17_message_templates_v1';
var messageTemplatesLoaded = false;
var DEFAULT_MESSAGE_TEMPLATES = {
  access: '{saludo}\n\nEstos son tus datos de acceso:\n\nApp: {app}\nUsuario: {usuario}\nContraseña: {password}\nFecha de expiración: {expiracion}\n\nRecuerda que te avisaré 15 días antes para su renovación.',
  expiry: '{saludo}\n\nEste es un aviso de que te quedan 15 días para que te caduque el servicio.\n\nFecha de caducidad: {expiracion}\n\nPuedes renovarlo cuando quieras para evitar cortes en el servicio.',
  renewed: '{saludo}\n\nTu servicio ha sido renovado correctamente.\n\nNueva fecha de expiración: {expiracion}\n\nEstamos en contacto.',
  expired: '{saludo}\n\nTu servicio expiró el día {expiracion}.\n\nSi quieres reactivarlo, dime y te lo renuevo.'
};
var messageTemplates = Object.assign({}, DEFAULT_MESSAGE_TEMPLATES);

function loadLocalMessageTemplates() {
  try {
    var saved = JSON.parse(localStorage.getItem(MESSAGE_TEMPLATE_STORAGE_KEY) || '{}');
    messageTemplates = Object.assign({}, DEFAULT_MESSAGE_TEMPLATES, saved || {});
  } catch(e) {
    messageTemplates = Object.assign({}, DEFAULT_MESSAGE_TEMPLATES);
  }
}

function saveLocalMessageTemplates() {
  try { localStorage.setItem(MESSAGE_TEMPLATE_STORAGE_KEY, JSON.stringify(messageTemplates)); } catch(e) {}
}

async function loadMessageTemplates(showMsg) {
  loadLocalMessageTemplates();

  if (!USE_SUPABASE) {
    messageTemplatesLoaded = true;
    return messageTemplates;
  }

  try {
    var db = initSupabase();
    var result = await db.from(SUPABASE_MESSAGE_TEMPLATES_TABLE).select('tipo,texto');
    if (result.error) throw result.error;

    (result.data || []).forEach(function(row){
      if (row && row.tipo && Object.prototype.hasOwnProperty.call(DEFAULT_MESSAGE_TEMPLATES, row.tipo)) {
        messageTemplates[row.tipo] = row.texto || DEFAULT_MESSAGE_TEMPLATES[row.tipo];
      }
    });

    saveLocalMessageTemplates();
    messageTemplatesLoaded = true;
    if (showMsg && typeof showToast === 'function') showToast('Plantillas cargadas');
  } catch(ex) {
    console.warn('No se pudieron cargar plantillas desde Supabase', ex);
    messageTemplatesLoaded = true;
    if (showMsg && typeof showToast === 'function') showToast('Usando plantillas locales. Revisa SQL message_templates si quieres sincronizarlas.', 'error');
  }

  return messageTemplates;
}

function messageTemplateValue(type) {
  return (messageTemplates && messageTemplates[type]) || DEFAULT_MESSAGE_TEMPLATES[type] || '';
}

function messageTemplateVars(c) {
  var name = c && c.name ? c.name : '';
  var saludo = name ? 'Hola ' + name + ' 👋' : 'Hola 👋';
  return {
    saludo: saludo,
    nombre: name || '',
    app: getClientMainApp(c),
    usuario: c && c.user ? c.user : '-',
    password: c && c.pass ? c.pass : '-',
    contrasena: c && c.pass ? c.pass : '-',
    expiracion: formatDate(c && c.expiry ? c.expiry : ''),
    servicio: c && c.service ? c.service : '-',
    telefono: c && c.phone ? c.phone : '',
    fecha_hoy: formatDate(new Date().toISOString().split('T')[0]),
    notas: c && c.notes ? c.notes : ''
  };
}

function applyMessageTemplate(type, c) {
  var tpl = messageTemplateValue(type);
  var vars = messageTemplateVars(c);
  return String(tpl || '').replace(/\{([a-zA-Z0-9_]+)\}/g, function(full, key){
    key = String(key || '').toLowerCase();
    return Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : full;
  });
}

async function openMessageTemplateEditor() {
  await loadMessageTemplates(false);

  var map = {
    msgTplAccess: 'access',
    msgTplExpiry: 'expiry',
    msgTplRenewed: 'renewed',
    msgTplExpired: 'expired'
  };

  Object.keys(map).forEach(function(id){
    var el = document.getElementById(id);
    if (el) el.value = messageTemplateValue(map[id]);
  });

  var err = document.getElementById('messageTemplateError');
  if (err) { err.textContent = ''; err.style.display = 'none'; }

  openSheet('messageTemplateSheet','messageTemplateOverlay');
}

async function saveMessageTemplates(btn) {
  var oldText = btn ? btn.textContent : '';
  var err = document.getElementById('messageTemplateError');
  var next = {
    access: (document.getElementById('msgTplAccess') || {}).value || DEFAULT_MESSAGE_TEMPLATES.access,
    expiry: (document.getElementById('msgTplExpiry') || {}).value || DEFAULT_MESSAGE_TEMPLATES.expiry,
    renewed: (document.getElementById('msgTplRenewed') || {}).value || DEFAULT_MESSAGE_TEMPLATES.renewed,
    expired: (document.getElementById('msgTplExpired') || {}).value || DEFAULT_MESSAGE_TEMPLATES.expired
  };

  messageTemplates = Object.assign({}, DEFAULT_MESSAGE_TEMPLATES, next);
  saveLocalMessageTemplates();

  try {
    if (err) { err.textContent = ''; err.style.display = 'none'; }
    if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }

    if (USE_SUPABASE) {
      var db = initSupabase();
      var userRes = await db.auth.getUser();
      var ownerId = userRes && userRes.data && userRes.data.user ? userRes.data.user.id : null;
      if (!ownerId) throw new Error('No se pudo identificar el usuario.');

      var rows = Object.keys(next).map(function(key){
        return {
          owner_id: ownerId,
          tipo: key,
          texto: next[key],
          updated_at: new Date().toISOString()
        };
      });

      var result = await db.from(SUPABASE_MESSAGE_TEMPLATES_TABLE).upsert(rows, { onConflict: 'owner_id,tipo' });
      if (result.error) throw result.error;
    }

    if (typeof showToast === 'function') showToast('Plantillas guardadas');
    closeSheet('messageTemplateSheet','messageTemplateOverlay');
  } catch(ex) {
    var msg = ex && ex.message ? ex.message : 'No se pudieron guardar las plantillas.';
    if (err) { err.textContent = 'Guardado local realizado. Error Supabase: ' + msg; err.style.display = 'block'; }
    else alert('Guardado local realizado. Error Supabase: ' + msg);
    if (typeof showToast === 'function') showToast('Guardado local. Revisa SQL de plantillas.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = oldText || 'Guardar plantillas'; }
  }
}

function resetMessageTemplatesToDefault() {
  var ok = confirm('¿Restaurar los textos originales de las 4 plantillas?');
  if (!ok) return;
  messageTemplates = Object.assign({}, DEFAULT_MESSAGE_TEMPLATES);
  saveLocalMessageTemplates();

  var ids = {
    msgTplAccess: 'access',
    msgTplExpiry: 'expiry',
    msgTplRenewed: 'renewed',
    msgTplExpired: 'expired'
  };
  Object.keys(ids).forEach(function(id){
    var el = document.getElementById(id);
    if (el) el.value = DEFAULT_MESSAGE_TEMPLATES[ids[id]];
  });

  if (typeof showToast === 'function') showToast('Textos originales restaurados. Pulsa Guardar plantillas para sincronizar.');
}


function cleanupDuplicateMessageTemplateButtons() {
  try {
    var messageSheet = document.getElementById('messageSheet');
    if (!messageSheet) return;
    var body = messageSheet.querySelector('.sheet-body');
    if (!body) return;

    var buttons = Array.prototype.slice.call(body.querySelectorAll('button')).filter(function(btn){
      return (btn.id === 'openMessageTemplateEditorBtn') ||
        (String(btn.getAttribute('onclick') || '').indexOf('openMessageTemplateEditor') >= 0) ||
        (String(btn.textContent || '').indexOf('Editar plantillas de mensajes') >= 0);
    });

    if (buttons.length <= 1) {
      if (buttons[0]) buttons[0].id = 'openMessageTemplateEditorBtn';
      return;
    }

    buttons.forEach(function(btn, index){
      if (index === 0) {
        btn.id = 'openMessageTemplateEditorBtn';
        btn.onclick = function(){ openMessageTemplateEditor(); };
      } else {
        btn.remove();
      }
    });
  } catch(e) {
    console.warn('No se pudieron limpiar botones duplicados de Msg', e);
  }
}

function ensureMessageTemplateEditorUi() {
  try {
    var messageSheet = document.getElementById('messageSheet');
    if (messageSheet) {
      var body = messageSheet.querySelector('.sheet-body');
      if (body && !body.querySelector('#openMessageTemplateEditorBtn, button[onclick*="openMessageTemplateEditor"]')) {
        var closeBtn = body.querySelector('button[onclick*="closeSheet"][onclick*="messageSheet"]');
        var btn = document.createElement('button');
        btn.className = 'btnFull primary';
        btn.id = 'openMessageTemplateEditorBtn';
        btn.style.marginTop = '12px';
        btn.innerHTML = '&#9998; Editar plantillas de mensajes';
        btn.onclick = function(){ openMessageTemplateEditor(); };
        if (closeBtn && closeBtn.parentNode === body) body.insertBefore(btn, closeBtn);
        else body.appendChild(btn);
      }
      var info = document.getElementById('messageInfo');
      if (info) info.textContent = 'Pulsa el tipo de mensaje para copiarlo. También puedes editar las plantillas y guardarlas para todos los clientes.';
    }

    if (!document.getElementById('messageTemplateSheet')) {
      var overlay = document.createElement('div');
      overlay.className = 'sheet-overlay';
      overlay.id = 'messageTemplateOverlay';
      overlay.onclick = function(){ closeSheet('messageTemplateSheet','messageTemplateOverlay'); };

      var sheet = document.createElement('div');
      sheet.className = 'sheet';
      sheet.id = 'messageTemplateSheet';
      sheet.innerHTML =
        '<div class="sheet-handle"></div>' +
        '<div class="sheet-header">' +
          '<h3>&#9998; Editar plantillas Msg</h3>' +
          '<button class="sheet-close" onclick="closeSheet(&quot;messageTemplateSheet&quot;,&quot;messageTemplateOverlay&quot;)">x</button>' +
        '</div>' +
        '<div class="sheet-body">' +
          '<div class="messageTemplateHelp">' +
            'Puedes cambiar los textos y se aplicarán a todos los clientes. Mantén las variables entre llaves para que la app ponga los datos de cada cliente.' +
            '<div class="messageTemplateVars">{saludo} · {nombre} · {app} · {usuario} · {password} · {expiracion} · {servicio} · {fecha_hoy}</div>' +
          '</div>' +
          '<div class="formGroup"><label>Datos de acceso</label><textarea id="msgTplAccess" class="msgTemplateTextarea" rows="9"></textarea></div>' +
          '<div class="formGroup"><label>Aviso de caducidad</label><textarea id="msgTplExpiry" class="msgTemplateTextarea" rows="8"></textarea></div>' +
          '<div class="formGroup"><label>Renovación OK</label><textarea id="msgTplRenewed" class="msgTemplateTextarea" rows="7"></textarea></div>' +
          '<div class="formGroup"><label>Cliente caducado</label><textarea id="msgTplExpired" class="msgTemplateTextarea" rows="7"></textarea></div>' +
          '<div class="formError" id="messageTemplateError"></div>' +
          '<button class="btnFull primary" id="messageTemplateSaveBtn" onclick="saveMessageTemplates(this)">&#128190; Guardar plantillas</button>' +
          '<button class="btnFull gray" onclick="resetMessageTemplatesToDefault()" style="margin-top:8px">&#8634; Restaurar textos originales</button>' +
          '<button class="btnFull gray" onclick="closeSheet(&quot;messageTemplateSheet&quot;,&quot;messageTemplateOverlay&quot;)" style="margin-top:8px">Cerrar</button>' +
        '</div>';

      document.body.appendChild(overlay);
      document.body.appendChild(sheet);
    }
    cleanupDuplicateMessageTemplateButtons();
  } catch(e) {
    console.warn('No se pudo preparar el editor de plantillas de mensajes', e);
  }
}

// ========== FIN PLANTILLAS EDITABLES DE MENSAJES ==========


function getClientMainApp(c) {
  if (!c || !c.apps || !c.apps.length) return '-';
  var a = c.apps[0];
  return a.customName ? a.customName : (a.name || '-');
}

function getClientById(id) {
  return clients.find(function(x){ return x.id === id; });
}

function buildClientMessage(c, type) {
  return applyMessageTemplate(type, c);
}

function openClientMessages(id) {
  messageTargetId = id;
  ensureMessageTemplateEditorUi();
  var c = getClientById(id);
  if (!c) return;
  var title = document.getElementById('messageSheetTitle');
  var info = document.getElementById('messageInfo');
  if (title) title.textContent = 'Mensajes · ' + c.name;
  if (info) info.textContent = 'Pulsa el tipo de mensaje para copiarlo. Si quieres cambiar el texto para todos los clientes, entra en “Editar plantillas de mensajes”.';
  openSheet('messageSheet','messageOverlay');
  setTimeout(function(){ ensureMessageTemplateEditorUi(); cleanupDuplicateMessageTemplateButtons(); }, 80);
}

function copyMessageText(txt, btn) {
  var fallback = function() {
    var ta = document.createElement('textarea');
    ta.value = txt;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try { document.execCommand('copy'); } catch(e) {}
    document.body.removeChild(ta);
  };
  var done = function(){
    if (btn) {
      var old = btn.innerHTML;
      btn.innerHTML = '&#10003; Copiado';
      btn.disabled = true;
      setTimeout(function(){ btn.innerHTML = old; btn.disabled = false; }, 1400);
    }
    if (typeof showToast === 'function') showToast('Mensaje copiado');
  };
  if (navigator.clipboard) {
    navigator.clipboard.writeText(txt).then(done).catch(function(){ fallback(); done(); });
  } else {
    fallback();
    done();
  }
}

async function copyClientMessage(type, btn) {
  var c = getClientById(messageTargetId);
  if (!c) return;
  await loadMessageTemplates(false);
  var txt = buildClientMessage(c, type);
  copyMessageText(txt, btn);
}

/* openDelete reemplazado por confirmación premium */
async function confirmDelete() {
  try {
    await deleteClientFromStore(deleteTargetId);
    clients=clients.filter(function(x){return x.id!==deleteTargetId;});
    saveData(); closeSheet('deleteSheet','deleteOverlay'); renderCards();
    if (typeof showToast === 'function') showToast('Cliente eliminado');
  } catch(ex) {
    if (typeof showToast === 'function') showToast('Error al eliminar: '+ex.message, 'error'); else alert('Error al eliminar: '+ex.message);
  }
}

function openDeleteAllClients() {
  closeSheet('menuSheet','menuOverlay');
  if (!clients.length) {
    if (typeof showToast === 'function') showToast('No hay clientes para borrar'); else alert('No hay clientes para borrar.');
    return;
  }
  var pass = document.getElementById('deleteAllPass');
  var err = document.getElementById('deleteAllError');
  var btn = document.getElementById('deleteAllConfirmBtn');
  if (pass) { pass.value = ''; pass.style.borderColor = ''; }
  if (err) { err.textContent = ''; err.style.display = 'none'; }
  if (btn) { btn.disabled = false; btn.textContent = 'Borrar todos los clientes'; }
  openSheet('deleteAllSheet','deleteAllOverlay');
  setTimeout(function(){ if (pass) pass.focus(); }, 250);
}


function setDeleteAllError(message) {
  var err = document.getElementById('deleteAllError');
  var passEl = document.getElementById('deleteAllPass');
  if (err) {
    err.textContent = message;
    err.style.display = 'block';
  }
  if (passEl) {
    passEl.style.borderColor = 'var(--red)';
    try { passEl.focus(); passEl.select(); } catch(e) {}
  }
  if (typeof showToast === 'function') showToast(message, 'error');
}

function clearDeleteAllError() {
  var err = document.getElementById('deleteAllError');
  var passEl = document.getElementById('deleteAllPass');
  if (err) {
    err.textContent = '';
    err.style.display = 'none';
  }
  if (passEl) passEl.style.borderColor = '';
}

async function verifyDeleteAllPassword(password) {
  if (!password) throw new Error('Escribe la contrasena para confirmar.');

  if (USE_SUPABASE) {
    var db = initSupabase();
    var userRes = await db.auth.getUser();
    if (userRes.error) throw userRes.error;
    var email = userRes.data && userRes.data.user && userRes.data.user.email;
    if (!email) throw new Error('No se ha podido comprobar el usuario actual. Cierra sesion y vuelve a entrar.');
    var res = await db.auth.signInWithPassword({ email: email, password: password });
    if (res.error) throw new Error('Contrasena incorrecta.');
    return true;
  }

  var okPass = ADMIN_PASS_HASH && (await sha256Text(password)) === ADMIN_PASS_HASH;
  if (!okPass) throw new Error('Contrasena incorrecta.');
  return true;
}

async function confirmDeleteAllClients() {
  var passEl = document.getElementById('deleteAllPass');
  var err = document.getElementById('deleteAllError');
  var btn = document.getElementById('deleteAllConfirmBtn');
  try {
    if (err) { err.textContent = ''; err.style.display = 'none'; }
    if (!clients.length) throw new Error('No hay clientes para borrar.');
    var password = passEl ? passEl.value : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Comprobando...'; }
    await verifyDeleteAllPassword(password);

    var total = clients.length;
    var really = confirm('Vas a borrar ' + total + ' clientes. Esta accion no se puede deshacer. ¿Continuar?');
    if (!really) {
      if (btn) { btn.disabled = false; btn.textContent = 'Borrar todos los clientes'; }
      return;
    }

    if (btn) btn.textContent = 'Borrando...';
    await deleteAllClientsFromStore();
    clients = [];
    saveData();
    closeSheet('deleteAllSheet','deleteAllOverlay');
    renderCards();
    updateStats();
    if (typeof showToast === 'function') showToast('Todos los clientes han sido borrados');
  } catch(ex) {
    var msg = ex && ex.message ? ex.message : 'Error al borrar clientes';
    var low = String(msg).toLowerCase();
    if (low.indexOf('contrasena incorrecta') !== -1 || low.indexOf('contraseña incorrecta') !== -1 || low.indexOf('invalid login') !== -1 || low.indexOf('invalid credentials') !== -1) {
      msg = 'Contraseña errónea. No se ha borrado ningún cliente.';
    }
    if (err) setDeleteAllError(msg);
    else alert('Error al borrar clientes: ' + msg);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Borrar todos los clientes'; }
  }
}

function openRenew(id) {
  renewTargetId=id;
  renewMonths=1;
  var c=clients.find(function(x){return x.id===id;});
  document.getElementById('renewInfo').textContent='Cliente: '+c.name+' \u00b7 Expira: '+formatDate(c.expiry);
  document.getElementById('renewMonthsVal').textContent='1';
  var amountEl = document.getElementById('renewAmount');
  var methodEl = document.getElementById('renewPaymentMethod');
  var notesEl = document.getElementById('renewPaymentNotes');
  var errEl = document.getElementById('renewPaymentError');
  var btn = document.getElementById('renewConfirmBtn');
  if (amountEl) {
    amountEl.value = '';
    amountEl.style.borderColor = '';
    amountEl.oninput = function(){
      if (String(amountEl.value || '').trim() !== '') {
        amountEl.style.borderColor = '';
        if (errEl) { errEl.textContent = ''; errEl.style.display = 'none'; }
      }
      if (btn) { btn.disabled = false; btn.innerHTML = '&#8635; Confirmar Renovacion'; }
    };
  }
  if (btn) { btn.disabled = false; btn.innerHTML = '&#8635; Confirmar Renovacion'; }
  if (methodEl) methodEl.value = 'Bizum';
  if (notesEl) notesEl.value = '';
  if (errEl) { errEl.textContent = ''; errEl.style.display = 'none'; }
  updateRenewHint(c);
  openSheet('renewSheet','renewOverlay');
}

function setRenewMonths(months) {
  renewMonths = Math.max(1, Math.min(24, Number(months || 1)));
  var val = document.getElementById('renewMonthsVal');
  if (val) val.textContent = renewMonths;
  var c = clients.find(function(x){ return x.id === renewTargetId; });
  if (c) updateRenewHint(c);
}

function openQuickRenew(id) {
  openRenew(id);
  setRenewMonths(1);
  setTimeout(function(){
    var amountEl = document.getElementById('renewAmount');
    if (amountEl) amountEl.focus();
    if (typeof showToast === 'function') showToast('Renovación rápida: elige meses, importe y confirma');
  }, 120);
}

function changeRenewMonths(delta) {
  renewMonths = Math.max(1, Math.min(24, renewMonths + delta));
  document.getElementById('renewMonthsVal').textContent = renewMonths;
  var c=clients.find(function(x){return x.id===renewTargetId;});
  if(c) updateRenewHint(c);
}
function updateRenewHint(c) {
  var base=c.expiry?new Date(c.expiry):new Date();
  var preview=new Date(base);
  preview.setMonth(preview.getMonth()+renewMonths);
  var previewStr=preview.toISOString().split('T')[0];
  document.getElementById('renewMonthsHint').textContent='Nueva fecha: '+formatDate(previewStr);
}
async function doRenew(markAsPending) {
  markAsPending = !!markAsPending;
  var c=clients.find(function(x){return x.id===renewTargetId;});
  if(!c) return;
  var amountEl = document.getElementById('renewAmount');
  var methodEl = document.getElementById('renewPaymentMethod');
  var notesEl = document.getElementById('renewPaymentNotes');
  var errEl = document.getElementById('renewPaymentError');
  var btn = document.getElementById('renewConfirmBtn');
  var pendingBtn = document.getElementById('renewPendingBtn');
  var rawAmount = amountEl ? String(amountEl.value || '').trim() : '';

  // IMPORTANTE: el importe vacio NO confirma como pagado.
  // Debe usarse "Paga mas tarde" o escribir una cantidad. Para gratis, escribir 0.
  if (!markAsPending && rawAmount === '') {
    if (errEl) {
      errEl.textContent = 'Importe obligatorio: escribe una cantidad o 0 si es gratis. Si te pagara despues, pulsa “Paga mas tarde”.';
      errEl.style.display = 'block';
    }
    if (amountEl) { amountEl.style.borderColor = 'var(--red)'; amountEl.focus(); }
    if (btn) { btn.disabled = false; btn.innerHTML = '&#8635; Confirmar Renovacion'; }
    return;
  }

  var amount = parseEuroAmount(rawAmount);
  if (isNaN(amount)) {
    if (errEl) { errEl.textContent = 'Importe no valido. Ejemplo: 10, 10,50 o 0'; errEl.style.display = 'block'; }
    if (amountEl) { amountEl.style.borderColor = 'var(--red)'; amountEl.focus(); }
    if (btn) { btn.disabled = false; btn.innerHTML = '&#8635; Confirmar Renovacion'; }
    return;
  }
  if (errEl) { errEl.textContent = ''; errEl.style.display = 'none'; }
  if (amountEl) amountEl.style.borderColor = '';
  var previousExpiry = c.expiry || '';
  var base=c.expiry?new Date(c.expiry):new Date();
  base.setMonth(base.getMonth()+renewMonths);
  var newExpiry = base.toISOString().split('T')[0];
  c.expiry=newExpiry;
  c.avisoRenovacionEnviado = false;
  c.avisoRenovacionFecha = null;
  c.avisoRenovacionExpiracion = null;
  c.avisoRenovacionContestado = false;
  c.avisoRenovacionContestadoFecha = null;
  c.avisoRenovacionContestadoExpiracion = null;
  c.avisoRenovacionRespuesta = null;
  try {
    if (btn) { btn.disabled = true; btn.textContent = 'Guardando renovacion...'; }
    if (pendingBtn) { pendingBtn.disabled = true; pendingBtn.textContent = 'Guardando paga mas tarde...'; }
    var saved = await saveClientToStore(c);
    var idx=clients.findIndex(function(x){return x.id===renewTargetId;});
    if(idx>=0) clients[idx]=saved;

    var renewalSaved = false;
    try {
      var item = await saveRenewalToStore({
        clientId: saved.id,
        clientName: saved.name,
        previousExpiry: previousExpiry,
        newExpiry: saved.expiry,
        months: renewMonths,
        amount: amount,
        paymentMethod: markAsPending ? 'Pendiente' : (methodEl ? methodEl.value : ''),
        paymentStatus: markAsPending ? 'pendiente' : 'pagado',
        paymentPaidAt: markAsPending ? '' : new Date().toISOString(),
        notes: notesEl ? notesEl.value.trim() : ''
      });
      renewalSaved = true;
      if (!renewals.find(function(r){ return r.id === item.id; })) renewals.unshift(item);
    } catch(payErr) {
      console.error(payErr);
      if (typeof showToast === 'function') showToast('Cliente renovado, pero el pago no se guardo. Revisa SQL renovaciones.', 'error');
    }

    saveData(); closeSheet('renewSheet','renewOverlay'); renderCards();
    var msg = 'Renovado ' + renewMonths + ' mes(es)!\nNueva fecha: '+formatDate(saved.expiry);
    if (renewalSaved) msg += markAsPending ? '\nPago pendiente registrado. Aparecera en Pendientes de pago.' : '\nPago registrado: ' + euro(amount);
    alert(msg);
  } catch(ex) {
    if (typeof showToast === 'function') showToast('Error al renovar: '+ex.message, 'error'); else alert('Error al renovar: '+ex.message);
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '&#8635; Confirmar Renovacion'; }
    if (pendingBtn) { pendingBtn.disabled = false; pendingBtn.innerHTML = '&#9203; Paga mas tarde'; }
  }
}


function pad2(n) { return String(n).padStart(2, '0'); }

function dateToIsoLocal(d) {
  if (!(d instanceof Date) || isNaN(d.getTime())) return '';
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function excelSerialToIsoDate(value) {
  var num = Number(value);
  if (!isFinite(num)) return '';
  // Excel/Sheets serial dates: day 1 = 1900-01-01. Using 1899-12-30 handles Excel's leap-year quirk.
  var utc = Math.round((num - 25569) * 86400 * 1000);
  var d = new Date(utc);
  return dateToIsoLocal(d);
}

function normalizeImportDate(value) {
  if (value === null || value === undefined || value === '') return '';

  if (value instanceof Date) return dateToIsoLocal(value);

  if (typeof value === 'number') return excelSerialToIsoDate(value);

  var s = String(value).trim();
  if (!s) return '';

  // Already in Supabase-friendly format.
  var iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return iso[1] + '-' + pad2(iso[2]) + '-' + pad2(iso[3]);

  // Excel serial sometimes arrives as text: "46203".
  if (/^\d+(\.\d+)?$/.test(s)) return excelSerialToIsoDate(Number(s));

  // Spanish format: dd/mm/yyyy or dd-mm-yyyy.
  var es = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (es) {
    var day = es[1], month = es[2], year = es[3];
    if (year.length === 2) year = '20' + year;
    return year + '-' + pad2(month) + '-' + pad2(day);
  }

  // Last fallback: try browser parsing and normalize.
  var parsed = new Date(s);
  if (!isNaN(parsed.getTime())) return dateToIsoLocal(parsed);

  return s;
}

function exportExcel() {
  closeSheet('menuSheet','menuOverlay');
  if(!clients.length){alert('No hay clientes para exportar.');return;}
  var rows = buildClientExportRows();
  var ws=XLSX.utils.json_to_sheet(rows);
  var wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,ws,'Clientes M17LIV3');
  XLSX.writeFile(wb,'M17LIV3_clientes_'+new Date().toISOString().split('T')[0]+'.xlsx');
  setLastBackupNow();
  if (typeof showToast === 'function') showToast('Copia de clientes exportada');
}

function importExcel(event) {
  var file=event.target.files[0]; if(!file) return;
  var reader=new FileReader();
  reader.onload=async function(e){
    try {
      var wb=XLSX.read(e.target.result,{type:'binary', cellDates:true});
      var ws=wb.Sheets[wb.SheetNames[0]];
      var rows=XLSX.utils.sheet_to_json(ws,{defval:''});
      var imported=0;
      for (var r=0; r<rows.length; r++) {
        var row = rows[r];
        if(!row['Nombre']||!row['Usuario']) continue;
        var svcRaw = (row['Servicio']||'TODO');
        var svc = (svcRaw==='ESPA\u00D1A'||svcRaw==='ESPANA') ? 'ESPANA' : 'TODO';
        var rowId = row['ID'] ? String(row['ID']).trim() : '';
        var existingIdx=clients.findIndex(function(c){return c.id===rowId;});
        // Para evitar errores al importar plantillas o excels con IDs antiguos,
        // solo conservamos el ID si existe ya en los clientes cargados.
        // Si no existe, se inserta como cliente nuevo y Supabase crea el ID.
        if (!rowId || existingIdx < 0 || !isUuid(rowId)) {
          rowId = '';
          existingIdx = -1;
        }
        var apps=(row['Apps']||'').split(' | ').filter(Boolean).map(function(a){
          var obj={};
          var mm=a.match(/MAC:([^\s]+)/); var cm=a.match(/CODE:([^\s]+)/);
          obj.mac=mm?mm[1]:''; obj.code=cm?cm[1]:'';
          obj.name=a.replace(/\s*MAC:[^\s]+/,'').replace(/\s*CODE:[^\s]+/,'').replace(/\s*\(.*?\)/,'').trim();
          var cu=a.match(/\(([^)]+)\)/); if(cu) obj.customName=cu[1];
          return obj;
        });
        var importedExpiry = normalizeImportDate(row['Expiracion']);
        var avisoRaw = String(row['AvisoRenovacion'] || '').trim().toLowerCase();
        var avisoImported = avisoRaw === 'si' || avisoRaw === 'sí' || avisoRaw === 'true' || avisoRaw === '1';
        var contestadoRaw = String(row['ContestadoAviso'] || '').trim().toLowerCase();
        var contestadoImported = contestadoRaw === 'si' || contestadoRaw === 'sí' || contestadoRaw === 'true' || contestadoRaw === '1';
        var nc={id:rowId,clientCode:String(row['ID cliente']||row['ID Cliente']||'').trim(),name:row['Nombre']||'',user:row['Usuario']||'',pass:row['Contrasena']||'',phone:cleanPhone(row['Telefono']||row['Teléfono']||row['Phone']||''),service:svc,connections:normalizeConnections(row['Conexiones'] || (existingIdx>=0 ? clients[existingIdx].connections : 1)),expiry:importedExpiry,notes:row['Notas']||'',tags:normalizeClientTags(row['Etiquetas']||''),apps:apps.length?apps:[],createdAt:row['Creado']||new Date().toISOString(),avisoRenovacionEnviado:avisoImported,avisoRenovacionFecha:row['FechaAviso']?normalizeImportDate(row['FechaAviso']):null,avisoRenovacionExpiracion:avisoImported?importedExpiry:null,avisoRenovacionContestado:avisoImported&&contestadoImported,avisoRenovacionContestadoFecha:row['FechaContestacion']?normalizeImportDate(row['FechaContestacion']):null,avisoRenovacionContestadoExpiracion:(avisoImported&&contestadoImported)?importedExpiry:null};
        var saved = await saveClientToStore(nc);
        if(existingIdx>=0) clients[existingIdx]=saved; else clients.push(saved);
        imported++;
      }
      saveData(); renderCards(); closeSheet('menuSheet','menuOverlay');
      alert('Importados/actualizados: '+imported+' clientes.');
    } catch(err){ alert('Error al importar: '+err.message); }
    event.target.value='';
  };
  reader.readAsBinaryString(file);
}

try { renderCards(); } catch(e) {}


async function refreshWebApp() {
  try {
    if (typeof showToast === 'function') showToast('Actualizando web-app...');

    if ('serviceWorker' in navigator) {
      try {
        var regs = await navigator.serviceWorker.getRegistrations();
        for (var i = 0; i < regs.length; i++) {
          try { await regs[i].update(); } catch (e) {}
        }
      } catch (e) {}
    }

    if ('caches' in window) {
      try {
        var keys = await caches.keys();
        await Promise.all(keys.filter(function(k){ return String(k).indexOf('m17liv3') !== -1; }).map(function(k){ return caches.delete(k); }));
      } catch (e) {}
    }

    setTimeout(function(){
      var url = new URL(window.location.href);
      url.searchParams.set('refresh', Date.now().toString());
      window.location.replace(url.toString());
    }, 350);
  } catch (ex) {
    window.location.reload();
  }
}


function showToast(msg, type) {
  var el = document.getElementById('toastMsg');
  if (!el) { alert(msg); return; }
  var isError = type === 'error';
  var isWarn = type === 'warning';
  var icon = isError ? '❌' : (isWarn ? '⚠️' : '✅');
  el.className = 'toastMsg toastVisible ' + (isError ? 'toastError' : (isWarn ? 'toastWarning' : 'toastOk'));
  el.innerHTML = '<span class="toastIcon">'+icon+'</span><span>'+esc(msg || '')+'</span>';
  el.style.transform = 'translateX(-50%) translateY(0)';
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(function() {
    el.style.transform = 'translateX(-50%) translateY(110px)';
    el.classList.remove('toastVisible');
  }, 2800);
}


function cartUpdatePreview(record) {
  var texto = record.texto || '';
  var imgUrl = record.imagen_dia || '';
  // Update preview text
  var prevText = document.getElementById('cart-prev-texto');
  if (prevText) prevText.textContent = texto || 'Sin publicar todavia';
  // Update preview image
  var prevEvento = document.getElementById('cart-prev-evento');
  var prevImg = document.getElementById('cart-prev-img');
  if (prevEvento) prevEvento.style.display = imgUrl ? 'block' : 'none';
  if (prevImg) { prevImg.src = imgUrl; prevImg.style.display = imgUrl ? 'block' : 'none'; }
}

// ========== LINKS FIJOS APP ==========
var FIXED_IMAGE_BUCKET = CONFIG.fixedImageBucket || 'cartelera';
var FIXED_IMAGE_SLOTS = [
  { key: 'pelicula_1', label: 'PELÍCULA RECOMENDADA 1', path: 'pelicula_recomendada_1.jpg', icon: '&#127916;' },
  { key: 'pelicula_2', label: 'PELÍCULA RECOMENDADA 2', path: 'pelicula_recomendada_2.jpg', icon: '&#127916;' },
  { key: 'pelicula_3', label: 'PELÍCULA RECOMENDADA 3', path: 'pelicula_recomendada_3_live_v2.jpg', icon: '&#127916;' },
  { key: 'serie_1', label: 'SERIE RECOMENDADA 1', path: 'serie_recomendada_1.jpg', icon: '&#127909;' },
  { key: 'serie_2', label: 'SERIE RECOMENDADA 2', path: 'serie_recomendada_2.jpg', icon: '&#127909;' },
  { key: 'serie_3', label: 'SERIE RECOMENDADA 3', path: 'serie_recomendada_3.jpg', icon: '&#127909;' }
];

var FIXED_IMAGE_SLOT_PATHS = {
  horarios_mundial: 'imagen_actual.jpg',
  pelicula_1: 'pelicula_recomendada_1.jpg',
  pelicula_2: 'pelicula_recomendada_2.jpg',
  pelicula_3: 'pelicula_recomendada_3_live_v2.jpg',
  serie_1: 'serie_recomendada_1.jpg',
  serie_2: 'serie_recomendada_2.jpg',
  serie_3: 'serie_recomendada_3.jpg'
};

function fixedSlotByKey(key) {
  var slot = FIXED_IMAGE_SLOTS.find(function(s){ return s.key === key; }) || FIXED_IMAGE_SLOTS[0];
  if (slot && FIXED_IMAGE_SLOT_PATHS[slot.key]) {
    var safeSlot = Object.assign({}, slot);
    safeSlot.path = FIXED_IMAGE_SLOT_PATHS[slot.key];
    return safeSlot;
  }
  return slot;
}

function fixedAppImageBaseUrl(slotKey) {
  try {
    var resolvedKey = slotKey || 'horarios_mundial';

    // Película 3 se sirve mediante una Edge Function pública que fuerza una
    // lectura nueva del JPG en cada petición. Así el enlace que usan los
    // clientes sigue siendo fijo y termina en .jpg, pero no hereda la caché
    // antigua del objeto de Supabase Storage.
    if (resolvedKey === 'pelicula_3' && CONFIG.movie3ProxyUrl) {
      return String(CONFIG.movie3ProxyUrl).trim();
    }

    var slot = fixedSlotByKey(resolvedKey);
    var sb = initSupabase();
    if (!sb || !sb.storage) return '';
    var result = sb.storage.from(FIXED_IMAGE_BUCKET).getPublicUrl(slot.path);
    return result && result.data && result.data.publicUrl ? result.data.publicUrl : '';
  } catch(e) { return ''; }
}

function fixedAppImageUrl(slotKey, noCache) {
  var url = fixedAppImageBaseUrl(slotKey);
  if (!url) return '';
  return noCache ? (url + (url.indexOf('?') === -1 ? '?' : '&') + 'v=' + Date.now()) : url;
}

function openFixedAppImage() {
  closeSheet('menuSheet','menuOverlay');
  openSheet('fixedImageSheet','fixedImageOverlay');
  try {
    renderFixedImageSlots();
  } catch(e) {
    console.error('Error al abrir Links fijos APP:', e);
    setFixedImageStatus('Error al cargar los links fijos: ' + (e && e.message ? e.message : 'desconocido'), 'error');
  }
}

function setFixedImageStatus(msg, type) {
  var el = document.getElementById('fixedImageStatus');
  if (!el) return;
  el.textContent = msg || '';
  el.style.color = type === 'error' ? '#ff4d4d' : (type === 'ok' ? '#69ff47' : '#7AA3C8');
}

function renderFixedImageSlots() {
  var wrap = document.getElementById('fixedImageSlotsWrap');
  if (!wrap) return;
  wrap.innerHTML = FIXED_IMAGE_SLOTS.map(function(slot){
    var link = fixedAppImageBaseUrl(slot.key);
    return '<div class="fixedSlotCard" data-slot="'+slot.key+'">' +
      '<div class="fixedSlotTop">' +
        '<div><div class="fixedSlotTitle">'+slot.icon+' '+esc(slot.label)+'</div><div class="fixedSlotPath">'+esc(slot.path)+'</div></div>' +
        '<button class="fixedSlotSmallBtn" onclick="loadFixedSlotImage(\''+slot.key+'\')">&#8634;</button>' +
      '</div>' +
      '<div class="fixedSlotLink" id="fixed-link-'+slot.key+'" onclick="copyFixedSlotLink(\''+slot.key+'\')">'+esc(link || 'No se pudo generar el enlace')+'</div>' +
      '<div class="fixedSlotActions">' +
        '<button onclick="copyFixedSlotLink(\''+slot.key+'\')">&#128203; Copiar link</button>' +
        '<button onclick="document.getElementById(\'fixed-file-'+slot.key+'\').click()">&#11014; Elegir imagen</button>' +
        '<button onclick="uploadFixedSlotImage(\''+slot.key+'\')" id="fixed-upload-'+slot.key+'">&#8635; Sustituir</button>' +
        '<button class="danger" onclick="deleteFixedSlotImage(\''+slot.key+'\')">&#128465; Borrar</button>' +
      '</div>' +
      '<input type="file" id="fixed-file-'+slot.key+'" accept="image/*" style="display:none" onchange="showSelectedFixedSlotName(\''+slot.key+'\')">' +
      '<div class="fixedSlotSelected" id="fixed-selected-'+slot.key+'">Ninguna imagen seleccionada</div>' +
      '<div class="fixedSlotPreviewGrid">' +
        '<div class="fixedSlotPreviewPanel">' +
          '<div class="fixedSlotPreviewLabel">Imagen actual</div>' +
          '<div class="fixedSlotPreviewBox"><img id="fixed-preview-'+slot.key+'" alt="'+esc(slot.label)+'" src="'+esc(fixedAppImageUrl(slot.key, true))+'" onerror="this.style.display=\'none\'" onload="this.style.display=\'block\'"></div>' +
        '</div>' +
        '<div class="fixedSlotPreviewPanel fixedSlotNewPreviewPanel" id="fixed-new-panel-'+slot.key+'" style="display:none">' +
          '<div class="fixedSlotPreviewLabel new">Nueva imagen seleccionada</div>' +
          '<div class="fixedSlotPreviewBox new"><img id="fixed-new-preview-'+slot.key+'" alt="Nueva '+esc(slot.label)+'" style="display:none"></div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join('');
  setFixedImageStatus('Tienes 6 enlaces fijos para películas y series.', 'ok');
}

function loadFixedAppImage() {
  renderFixedImageSlots();
}

function loadFixedSlotImage(slotKey) {
  var slot = fixedSlotByKey(slotKey);
  var img = document.getElementById('fixed-preview-' + slot.key);
  var linkEl = document.getElementById('fixed-link-' + slot.key);
  if (linkEl) linkEl.textContent = fixedAppImageBaseUrl(slot.key) || 'No se pudo generar el enlace';
  if (img) {
    img.style.display = 'block';
    img.onerror = function(){ this.style.display='none'; setFixedImageStatus('Todavía no hay imagen subida para ' + slot.label + '.', 'error'); };
    img.onload = function(){ this.style.display='block'; setFixedImageStatus(slot.label + ' actualizada en pantalla.', 'ok'); };
    img.src = fixedAppImageUrl(slot.key, true);
  }
}

var FIXED_SLOT_OBJECT_URLS = {};

function showSelectedFixedSlotName(slotKey) {
  var input = document.getElementById('fixed-file-' + slotKey);
  var label = document.getElementById('fixed-selected-' + slotKey);
  var newPanel = document.getElementById('fixed-new-panel-' + slotKey);
  var newPreview = document.getElementById('fixed-new-preview-' + slotKey);
  var file = input && input.files ? input.files[0] : null;

  if (FIXED_SLOT_OBJECT_URLS[slotKey]) {
    try { URL.revokeObjectURL(FIXED_SLOT_OBJECT_URLS[slotKey]); } catch(e) {}
    delete FIXED_SLOT_OBJECT_URLS[slotKey];
  }

  if (!file) {
    if (label) label.textContent = 'Ninguna imagen seleccionada';
    if (newPanel) newPanel.style.display = 'none';
    if (newPreview) { newPreview.removeAttribute('src'); newPreview.style.display = 'none'; }
    return;
  }

  var sizeMb = file.size ? (file.size / (1024 * 1024)).toFixed(2) : '0.00';
  if (label) label.textContent = 'Seleccionada: ' + file.name + ' · ' + sizeMb + ' MB';

  if (!file.type || file.type.indexOf('image/') !== 0) {
    if (newPanel) newPanel.style.display = 'none';
    if (newPreview) { newPreview.removeAttribute('src'); newPreview.style.display = 'none'; }
    setFixedImageStatus('El archivo seleccionado no parece una imagen.', 'error');
    return;
  }

  if (newPanel && newPreview) {
    var objectUrl = URL.createObjectURL(file);
    FIXED_SLOT_OBJECT_URLS[slotKey] = objectUrl;
    newPreview.src = objectUrl;
    newPreview.style.display = 'block';
    newPanel.style.display = 'block';
    setFixedImageStatus('Previsualización lista. Revisa la imagen y pulsa “Sustituir” para subirla.', 'ok');
  }
}

function clearFixedSlotSelection(slotKey) {
  var input = document.getElementById('fixed-file-' + slotKey);
  if (input) input.value = '';
  if (FIXED_SLOT_OBJECT_URLS[slotKey]) {
    try { URL.revokeObjectURL(FIXED_SLOT_OBJECT_URLS[slotKey]); } catch(e) {}
    delete FIXED_SLOT_OBJECT_URLS[slotKey];
  }
  var label = document.getElementById('fixed-selected-' + slotKey);
  var newPanel = document.getElementById('fixed-new-panel-' + slotKey);
  var newPreview = document.getElementById('fixed-new-preview-' + slotKey);
  if (label) label.textContent = 'Ninguna imagen seleccionada';
  if (newPanel) newPanel.style.display = 'none';
  if (newPreview) { newPreview.removeAttribute('src'); newPreview.style.display = 'none'; }
}

async function copyFixedSlotLink(slotKey) {
  var link = fixedAppImageBaseUrl(slotKey);
  if (!link) { showToast('No hay link para copiar', 'error'); return; }
  try {
    await navigator.clipboard.writeText(link);
    showToast('Link fijo copiado');
  } catch(e) { showToast('No se pudo copiar', 'error'); }
}

async function copyFixedAppImageLink() {
  await copyFixedSlotLink('horarios_mundial');
}

async function uploadFixedSlotImage(slotKey) {
  var slot = fixedSlotByKey(slotKey);
  var fileInput = document.getElementById('fixed-file-' + slot.key);
  var file = fileInput && fileInput.files ? fileInput.files[0] : null;
  if (!file) { showToast('Selecciona una imagen primero', 'error'); return; }
  if (!file.type || file.type.indexOf('image/') !== 0) { showToast('El archivo debe ser una imagen', 'error'); return; }
  var btn = document.getElementById('fixed-upload-' + slot.key);
  if (btn) { btn.disabled = true; btn.textContent = 'Subiendo...'; }
  setFixedImageStatus('Subiendo y sustituyendo ' + slot.label + '...', '');
  try {
    var sb = initSupabase();
    var res = await sb.storage.from(FIXED_IMAGE_BUCKET).upload(slot.path, file, {
      cacheControl: '1',
      upsert: true,
      contentType: file.type || 'image/jpeg'
    });
    if (res.error) throw res.error;
    clearFixedSlotSelection(slot.key);
    loadFixedSlotImage(slot.key);
    showToast(slot.label + ' sustituida correctamente');
  } catch(e) {
    var msg = e && e.message ? e.message : 'Error al subir imagen';
    setFixedImageStatus('Error: ' + msg + '. Revisa el SQL de permisos para los 7 links fijos.', 'error');
    showToast('Error al subir imagen', 'error');
  }
  if (btn) { btn.disabled = false; btn.textContent = '↻ Sustituir'; }
}

async function uploadFixedAppImage() {
  await uploadFixedSlotImage('horarios_mundial');
}

async function deleteFixedSlotImage(slotKey) {
  var slot = fixedSlotByKey(slotKey);
  if (!confirm('Borrar la imagen de ' + slot.label + '? El link seguirá siendo el mismo, pero no mostrará imagen hasta subir una nueva.')) return;
  try {
    var sb = initSupabase();
    var res = await sb.storage.from(FIXED_IMAGE_BUCKET).remove([slot.path]);
    if (res.error) throw res.error;
    var preview = document.getElementById('fixed-preview-' + slot.key);
    if (preview) { preview.removeAttribute('src'); preview.style.display = 'none'; }
    setFixedImageStatus(slot.label + ' borrada. Puedes subir una nueva cuando quieras.', 'ok');
    showToast('Imagen borrada');
  } catch(e) {
    setFixedImageStatus('Error al borrar: ' + (e && e.message ? e.message : 'desconocido'), 'error');
    showToast('Error al borrar imagen', 'error');
  }
}

async function deleteFixedAppImage() {
  await deleteFixedSlotImage('horarios_mundial');
}
// ========== FIN LINKS FIJOS APP ==========

// ========== CARTELERA ADMIN ==========
var CART_BIN_ID = CONFIG.cartBinId || '';
var CART_KEY = CONFIG.cartKey || '';
var CART_IMGBB_KEY = CONFIG.cartImgBBKey || '';


// ========== DETECCION AUTOMATICA DE EVENTOS PARA RESULTADOS V26 ==========
function cartEscapeHtml(value) { return String(value == null ? '' : value).replace(/[&<>"']/g,function(ch){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]; }); }

function cartNormalizeSportLabel(text) {
  var t = String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  if (/ciclismo|cycling|tour de francia|tour de polonia|vuelta a/.test(t)) return 'Cycling';
  if (/padel|pádel|premier padel/.test(t)) return 'Padel';
  if (/tenis|tennis|atp|wta|montreal/.test(t)) return 'Tennis';
  if (/golf|wyndham|ladies european tour|liv golf/.test(t)) return 'Golf';
  if (/motociclismo|motogp|moto gp|formula 1|f1|motor/.test(t)) return 'Motorsport';
  if (/natacion|natación|acuatic|swimming/.test(t)) return 'Swimming';
  if (/baloncesto|basket|nba|wnba|acb|euroleague/.test(t)) return 'Basketball';
  if (/beisbol|béisbol|baseball|mlb/.test(t)) return 'Baseball';
  if (/hockey|nhl/.test(t)) return 'Hockey';
  if (/balonmano|handball/.test(t)) return 'Handball';
  if (/voleibol|volleyball/.test(t)) return 'Volleyball';
  if (/futbol|fútbol|football|soccer|champions|laliga|premier|serie a|bundesliga|mundial/.test(t)) return 'Football';
  return '';
}

function cartSportIcon(sport) {
  return sport === 'Cycling' ? '&#128692;' :
    sport === 'Padel' ? '&#127934;' :
    sport === 'Tennis' ? '&#127934;' :
    sport === 'Golf' ? '&#9971;' :
    sport === 'Motorsport' ? '&#127949;' :
    sport === 'Swimming' ? '&#127946;' :
    sport === 'Basketball' ? '&#127936;' :
    sport === 'Baseball' ? '&#9918;' :
    sport === 'Hockey' ? '&#127954;' :
    sport === 'Handball' ? '&#129342;' :
    sport === 'Volleyball' ? '&#127952;' : '&#9917;';
}

function cartCleanParticipant(text) {
  var s = String(text || '')
    .replace(/\s+(?:📺|🗂)\s*(?:CANAL|CARPETA)?\s*:?.*$/i,'')
    .replace(/\s+[|·]\s+.*$/,'')
    .replace(/^[\s\-–—|:;,.•·▪▫►▶◆◇★⭐⚽🏀🏈⚾🏒🤾🏐🎾]+/g,'')
    .replace(/[\s\-–—|:;,.•·▪▫►▶◆◇★⭐⚽🏀🏈⚾🏒🤾🏐🎾]+$/g,'')
    .replace(/\s+/g,' ')
    .trim();

  // Si la cartelera incluye bandera de país antes del participante,
  // nos quedamos con el texto posterior a la ÚLTIMA bandera.
  // Ej.: "TORNEO DE MONTREAL 🇨🇿 Lehecka" -> "Lehecka".
  try {
    var flags = Array.from(s.matchAll(/[\u{1F1E6}-\u{1F1FF}]{2}\s*/gu));
    if (flags.length) {
      var last = flags[flags.length - 1];
      s = s.slice((last.index || 0) + last[0].length).trim();
    }
  } catch (_) {}

  return s.trim();
}

function cartParseDailyEvents(text) {
  var rawLines = String(text || '').split(/\r?\n/);
  var events = [];
  var rejected = [];
  var currentSport = '';
  var seen = {};

  function normLine(raw) {
    return String(raw || '').replace(/\u00a0/g,' ').replace(/\s+/g,' ').trim();
  }
  function isTimed(line) {
    return /^\s*⏰/.test(line) || /^\s*[0-2]?\d[:.][0-5]\d\b/.test(line);
  }
  function isMeta(line) {
    return /^\s*(?:📺|🗂)/.test(line);
  }
  function hasVersus(line) {
    return /(?:🆚|\bvs\.?\b|\bv\.?\b|\bcontra\b)/i.test(line);
  }

  for (var idx = 0; idx < rawLines.length; idx++) {
    var line = normLine(rawLines[idx]);
    if (!line) continue;

    // Encabezados de deporte: actualizan el contexto y no generan evento.
    if (!isTimed(line)) {
      var headerSport = cartNormalizeSportLabel(line);
      if (headerSport && line.length < 90 && !isMeta(line)) currentSport = headerSport;
      continue;
    }

    var timeMatch = line.match(/(?:^|⏰\s*)([0-2]?\d[:.][0-5]\d)/);
    if (!timeMatch) continue;
    var hora = timeMatch[1].replace('.',':');

    var title = line
      .replace(/^\s*⏰\s*[0-2]?\d[:.][0-5]\d\s*[-–—|·:]?\s*/,'')
      .replace(/^\s*[0-2]?\d[:.][0-5]\d\s*[-–—|·:]?\s*/,'')
      .trim();

    if (!title) {
      rejected.push({ linea: idx + 1, texto: line });
      continue;
    }

    // V47: una entrada puede ocupar varias líneas. Ejemplo real:
    // ⏰ 13:00 · PRETEMPORADA
    // 🇬🇧 Manchester City 🆚 🇪🇸 Atlético de Madrid
    // 📺 CANAL: ...
    // 🗂 CARPETA: ...
    // Recogemos las líneas auxiliares hasta el siguiente evento o encabezado.
    var blockLines = [line];
    var continuation = [];
    var j = idx + 1;
    for (; j < rawLines.length; j++) {
      var next = normLine(rawLines[j]);
      if (!next) continue;
      if (isTimed(next)) break;

      var nextHeaderSport = cartNormalizeSportLabel(next);
      if (nextHeaderSport && next.length < 90 && !isMeta(next) && !hasVersus(next)) {
        break;
      }

      blockLines.push(next);
      continuation.push(next);
    }

    // Saltamos las líneas de continuación ya consumidas. El encabezado o el
    // siguiente evento se procesará normalmente en la siguiente vuelta.
    if (j > idx + 1) idx = j - 1;

    // El deporte explícito del título tiene prioridad sobre un contexto antiguo.
    // Esto corrige casos como LIV GOLF / FÓRMULA 1 / PREMIER PADEL mal heredados.
    var titleSport = cartNormalizeSportLabel(title);
    var sport = titleSport || currentSport || 'Unknown';
    var type = 'event';
    var home = '';
    var away = '';

    // Buscamos el enfrentamiento tanto en la línea principal como en las líneas
    // de continuación. Así no perdemos partidos cuando la competición y los
    // equipos están en líneas separadas.
    var candidateLines = [title].concat(continuation);
    var matchText = '';
    for (var c = 0; c < candidateLines.length; c++) {
      if (hasVersus(candidateLines[c])) { matchText = candidateLines[c]; break; }
    }

    if (matchText) {
      var versus = matchText.match(/\s*(?:🆚|\bvs\.?\b|\bv\.?\b|\bcontra\b)\s*/i);
      if (versus) {
        var pos = versus.index;
        var left = matchText.slice(0, pos).trim();
        var right = matchText.slice(pos + versus[0].length).trim();

        // Si el enfrentamiento está en la misma línea que la competición,
        // retiramos prefijos tipo "Pretemporada:" o "Torneo:".
        if (left.indexOf(':') >= 0) {
          var chunks = left.split(':');
          left = chunks[chunks.length - 1].trim();
        }

        home = cartCleanParticipant(left);
        away = cartCleanParticipant(right);
        if (home.length > 1 && away.length > 1) type = 'match';
        else { home = ''; away = ''; }
      }
    }

    var sourceLine = blockLines.join(' ');
    var key = (sport + '|' + hora + '|' + title + '|' + home + '|' + away).toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;

    events.push({
      id: 'm17-' + (idx + 1) + '-' + Date.now().toString(36),
      sport: sport,
      type: type,
      title: title,
      home: home,
      away: away,
      time: hora,
      sourceLine: sourceLine
    });
  }

  return { events: events, rejected: rejected };
}

function cartRenderDetectedEvents(text) {
  var inline = document.getElementById('cart-detected-inline');
  var count = document.getElementById('cart-detected-count');
  if (!inline || !count) return;

  var raw = String(text || '').trim();
  if (!raw) {
    inline.style.display = 'none';
    count.textContent = '0 eventos';
    return;
  }

  var parsed = cartParseDailyEvents(text);
  count.textContent = parsed.events.length + (parsed.events.length === 1 ? ' evento' : ' eventos');
  inline.style.display = 'inline-flex';
}
// ========== FIN DETECCION AUTOMATICA DE EVENTOS V28 MINIMAL ==========

function openCartelera() {
  closeSheet('menuSheet','menuOverlay');
  var base = window.location.href.replace('index.html','').split('?')[0];
  if (!base.endsWith('/')) base += '/';
  document.getElementById('clienteLinkBox').textContent = base + 'cartelera.html';
  cartLoadExisting();
  openSheet('carteleraSheet','carteleraOverlay');
}

function copyClienteLink() {
  var link = document.getElementById('clienteLinkBox').textContent;
  navigator.clipboard.writeText(link).then(function() {
    showToast('Enlace copiado!');
  }).catch(function() { showToast('No se pudo copiar','error'); });
}

function cartMadridDateKey() {
  var parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  var values = {};
  parts.forEach(function(part) {
    if (part.type !== 'literal') values[part.type] = part.value;
  });
  return values.year + '-' + values.month + '-' + values.day;
}

async function cartLoadExisting() {
  try {
    var res = await fetch('https://api.jsonbin.io/v3/b/' + CART_BIN_ID + '/latest', {
      headers: { 'X-Master-Key': CART_KEY, 'X-Access-Key': CART_KEY }
    });
    if (!res.ok) return;
    var data = await res.json();
    var record = data.record || {};
    var today = cartMadridDateKey();
    var publicationDate = String(record.eventos_fecha || '').slice(0, 10);
    var isToday = publicationDate === today;
    var texto = isToday ? (record.texto || '') : '';
    document.getElementById('cart-texto').value = texto;
    document.getElementById('cart-char-count').textContent = texto.length + ' caracteres';
    cartRenderDetectedEvents(texto);
    var imgUrl = isToday ? (record.imagen_dia || '') : '';
    if (imgUrl) {
      document.getElementById('cart-img-link').textContent = imgUrl;
      document.getElementById('cart-imgbb-result').style.display = 'block';
      document.getElementById('cart-preview-img').src = imgUrl;
    } else {
      document.getElementById('cart-imgbb-result').style.display = 'none';
      document.getElementById('cart-img-link').textContent = '';
      document.getElementById('cart-preview-img').removeAttribute('src');
    }
    var visits = record.visits || {};
    document.getElementById('cart-visits-today').textContent = visits[today] || 0;
    var total = Object.values(visits).reduce(function(a,b){ return a+b; }, 0);
    document.getElementById('cart-visits-total').textContent = total;


  } catch(e) {}
}

async function cartSave() {
  var btn = document.getElementById('cart-save-btn');
  var texto = document.getElementById('cart-texto').value;
  btn.disabled = true;
  btn.textContent = 'Guardando...';
  try {
    var res = await fetch('https://api.jsonbin.io/v3/b/' + CART_BIN_ID + '/latest', {
      headers: { 'X-Master-Key': CART_KEY, 'X-Access-Key': CART_KEY }
    });
    var data = await res.json();
    var record = data.record || {};
    var parsedEvents = cartParseDailyEvents(texto);
    record.texto = texto;
    record.eventos_datos = parsedEvents.events;
    record.eventos_fecha = cartMadridDateKey();
    record.eventos_actualizados = new Date().toISOString();

    // V42: snapshot exclusivo para la página de resultados.
    // Así, aunque otra herramienta de Cartelera modifique después record.texto,
    // resultados.html conserva exactamente los eventos que se publicaron al
    // pulsar "Guardar y publicar".
    record.resultados_texto = texto;
    record.resultados_eventos = parsedEvents.events;
    record.resultados_fecha = record.eventos_fecha;
    record.resultados_actualizados = record.eventos_actualizados;
    var saveRes = await fetch('https://api.jsonbin.io/v3/b/' + CART_BIN_ID, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Master-Key': CART_KEY, 'X-Access-Key': CART_KEY },
      body: JSON.stringify(record)
    });
    if (saveRes.ok) { 
      showToast('Cartelera publicada · ' + parsedEvents.events.length + ' eventos detectados');
      cartRenderDetectedEvents(texto);
      cartUpdatePreview(record);
    }
    else { showToast('Error al guardar','error'); }
  } catch(e) { showToast('Error de red','error'); }
  btn.disabled = false;
  btn.textContent = 'Guardar y publicar';
}

async function cartClear() {
  if (!confirm('¿Borrar toda la cartelera y también la imagen de EVENTO DEL DÍA?')) return;

  var txt = document.getElementById('cart-texto');
  var count = document.getElementById('cart-char-count');
  var imgBox = document.getElementById('cart-imgbb-result');
  var imgFile = document.getElementById('cart-img-file');
  var imgLink = document.getElementById('cart-img-link');
  var previewImg = document.getElementById('cart-preview-img');
  var prevEvento = document.getElementById('cart-prev-evento');
  var prevImg = document.getElementById('cart-prev-img');
  var prevTexto = document.getElementById('cart-prev-texto');
  var btn = document.getElementById('cart-save-btn');

  if (txt) txt.value = '';
  if (count) count.textContent = '0 caracteres';
  if (btn) { btn.disabled = true; btn.textContent = 'Borrando...'; }

  try {
    var res = await fetch('https://api.jsonbin.io/v3/b/' + CART_BIN_ID + '/latest', {
      headers: { 'X-Master-Key': CART_KEY, 'X-Access-Key': CART_KEY }
    });
    var data = await res.json();
    var record = data.record || {};

    record.texto = '';
    record.eventos_datos = [];
    record.resultados_texto = '';
    record.resultados_eventos = [];
    record.resultados_fecha = '';
    record.resultados_actualizados = new Date().toISOString();
    record.eventos_fecha = cartMadridDateKey();
    record.eventos_actualizados = new Date().toISOString();
    delete record.imagen_dia;

    var saveRes = await fetch('https://api.jsonbin.io/v3/b/' + CART_BIN_ID, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Master-Key': CART_KEY, 'X-Access-Key': CART_KEY },
      body: JSON.stringify(record)
    });

    if (!saveRes.ok) throw new Error('No se pudo guardar el borrado');

    if (imgBox) imgBox.style.display = 'none';
    if (imgFile) imgFile.value = '';
    if (imgLink) imgLink.textContent = '';
    if (previewImg) previewImg.removeAttribute('src');
    if (prevEvento) prevEvento.style.display = 'none';
    if (prevImg) prevImg.removeAttribute('src');
    if (prevTexto) prevTexto.textContent = 'Sin publicar todavia';
    cartRenderDetectedEvents('');

    cartUpdatePreview(record);
    showToast('Cartelera e imagen del evento borradas');
  } catch(e) {
    showToast('Error al borrar cartelera', 'error');
  }

  if (btn) { btn.disabled = false; btn.textContent = 'Guardar y publicar'; }
}

async function cartUploadImage() {
  var fileInput = document.getElementById('cart-img-file');
  var file = fileInput.files[0];
  if (!file) { showToast('Selecciona una imagen primero','error'); return; }
  var btn = document.getElementById('cart-upload-btn');
  btn.disabled = true;
  btn.textContent = 'Subiendo...';
  try {
    var formData = new FormData();
    formData.append('image', file);
    var res = await fetch('https://api.imgbb.com/1/upload?key=' + CART_IMGBB_KEY, { method: 'POST', body: formData });
    var data = await res.json();
    if (data.success) {
      var url = data.data.url;
      document.getElementById('cart-img-link').textContent = url;
      document.getElementById('cart-imgbb-result').style.display = 'block';
      document.getElementById('cart-preview-img').src = url;
      var r2 = await fetch('https://api.jsonbin.io/v3/b/' + CART_BIN_ID + '/latest', {
        headers: { 'X-Master-Key': CART_KEY, 'X-Access-Key': CART_KEY }
      });
      var d2 = await r2.json();
      var rec2 = d2.record || {};
      rec2.imagen_dia = url;
      var putRes = await fetch('https://api.jsonbin.io/v3/b/' + CART_BIN_ID, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-Master-Key': CART_KEY, 'X-Access-Key': CART_KEY },
        body: JSON.stringify(rec2)
      });
      if (putRes.ok) {
        showToast('Imagen publicada como evento!');
        cartUpdatePreview(rec2);
      } else { showToast('Imagen subida pero error al publicar','error'); }
    } else { throw new Error(); }
  } catch(e) { showToast('Error al subir imagen','error'); }
  btn.disabled = false;
  btn.textContent = 'Subir';
}

async function cartRemoveImage() {
  if (!confirm('Quitar la imagen del evento?')) return;
  try {
    var res = await fetch('https://api.jsonbin.io/v3/b/' + CART_BIN_ID + '/latest', {
      headers: { 'X-Master-Key': CART_KEY, 'X-Access-Key': CART_KEY }
    });
    var data = await res.json();
    var record = data.record || {};
    delete record.imagen_dia;
    await fetch('https://api.jsonbin.io/v3/b/' + CART_BIN_ID, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Master-Key': CART_KEY, 'X-Access-Key': CART_KEY },
      body: JSON.stringify(record)
    });
    document.getElementById('cart-imgbb-result').style.display = 'none';
    document.getElementById('cart-img-file').value = '';
    showToast('Imagen del evento eliminada');
  } catch(e) { showToast('Error al eliminar imagen','error'); }
}

async function cartResetVisits() {
  if (!confirm('Resetear el contador de visitas de hoy?')) return;
  try {
    var res = await fetch('https://api.jsonbin.io/v3/b/' + CART_BIN_ID + '/latest', {
      headers: { 'X-Master-Key': CART_KEY, 'X-Access-Key': CART_KEY }
    });
    var data = await res.json();
    var record = data.record || {};
    var today = new Date().toISOString().slice(0,10);
    if (record.visits) delete record.visits[today];
    await fetch('https://api.jsonbin.io/v3/b/' + CART_BIN_ID, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Master-Key': CART_KEY, 'X-Access-Key': CART_KEY },
      body: JSON.stringify(record)
    });
    document.getElementById('cart-visits-today').textContent = '0';
    var total = Object.values(record.visits || {}).reduce(function(a,b){ return a+b; }, 0);
    document.getElementById('cart-visits-total').textContent = total;
    showToast('Contador reseteado');
  } catch(e) { showToast('Error al resetear','error'); }
}

// ========== GENERADOR CARTELERA DIARIA ==========
var dailyPosterLastBlob = null;
var dailyPosterLastUrl = '';

function dailyPosterSetStatus(msg, type) {
  var el = document.getElementById('dailyPosterStatus');
  if (!el) return;
  el.textContent = msg || '';
  el.className = 'dailyPosterStatus ' + (type || '');
}

function dailyPosterUseCartText() {
  var source = document.getElementById('cart-texto');
  var target = document.getElementById('dailyPosterText');
  if (!target) return;
  target.value = source && source.value ? source.value : '';
  if (!target.value) {
    showToast('No hay texto en la cartelera actual', 'warning');
  } else {
    showToast('Texto copiado al generador');
    dailyPosterSetStatus('Texto listo. Pulsa “Generar imagen”.', 'ok');
  }
}

function dailyPosterDefaultDateText() {
  try {
    var d = new Date();
    var txt = d.toLocaleDateString('es-ES', { weekday:'long', day:'numeric', month:'long', year:'numeric' });
    return txt.charAt(0).toUpperCase() + txt.slice(1);
  } catch(e) {
    return 'Cartelera del día';
  }
}

function dailyPosterCleanLine(line) {
  return String(line || '').replace(/\s+/g, ' ').trim();
}

function dailyPosterParse(raw) {
  raw = String(raw || '').replace(/\r/g, '');
  var lines = raw.split('\n').map(function(l){ return l.trim(); }).filter(function(l){
    if (!l) return false;
    if (/^[.…·\-\_]{5,}$/.test(l.replace(/\s/g,''))) return false;
    return true;
  });

  var date = '';
  if (lines.length && !/^(⏰|📺|🗂|⚽)/.test(lines[0])) date = lines.shift();
  if (!date) date = dailyPosterDefaultDateText();

  var category = '';
  var events = [];
  var current = null;

  lines.forEach(function(line){
    if (/^⚽/.test(line) || (/^[A-ZÁÉÍÓÚÜÑ0-9\s·\-]+$/.test(line.replace(/[⚽️]/g,'')) && line.length < 60 && line.indexOf('🆚') < 0 && line.indexOf(':') < 0)) {
      category = line.replace(/⚽️?/g, '').trim() || category;
      return;
    }
    if (/^⏰/.test(line)) {
      if (current) events.push(current);
      var clean = line.replace(/^⏰\s*/, '');
      var parts = clean.split(/\s+[–-]\s+/);
      var time = parts.length > 1 ? parts.shift() : '';
      current = { time: dailyPosterCleanLine(time), title: dailyPosterCleanLine(parts.join(' – ') || clean), tv: '', group: '', extra: [] };
      return;
    }
    if (/^📺/.test(line) && current) {
      current.tv = dailyPosterCleanLine(line.replace(/^📺\s*/, ''));
      return;
    }
    if (/^🗂/.test(line) && current) {
      current.group = dailyPosterCleanLine(line.replace(/^🗂\s*/, ''));
      return;
    }
    if (current) current.extra.push(dailyPosterCleanLine(line));
    else if (!category) category = line;
  });
  if (current) events.push(current);

  if (!category) category = 'FÚTBOL INTERNACIONAL';
  if (!events.length && raw.trim()) {
    events.push({ time:'', title: raw.trim().split('\n').slice(0, 3).join(' · '), tv:'', group:'', extra:[] });
  }

  return { date: date, category: category, events: events };
}

function dailyPosterRoundRect(ctx, x, y, w, h, r, fill, stroke) {
  r = Math.min(r, w/2, h/2);
  ctx.beginPath();
  ctx.moveTo(x+r, y);
  ctx.arcTo(x+w, y, x+w, y+h, r);
  ctx.arcTo(x+w, y+h, x, y+h, r);
  ctx.arcTo(x, y+h, x, y, r);
  ctx.arcTo(x, y, x+w, y, r);
  ctx.closePath();
  if (fill) ctx.fill();
  if (stroke) ctx.stroke();
}

function dailyPosterWrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  text = String(text || '');
  var words = text.split(/\s+/);
  var line = '';
  var lines = [];
  words.forEach(function(word){
    var test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  });
  if (line) lines.push(line);
  if (maxLines && lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    var last = lines[lines.length - 1] || '';
    while (last.length && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = last + '…';
  }
  lines.forEach(function(l, i){ ctx.fillText(l, x, y + i * lineHeight); });
  return lines.length * lineHeight;
}

function dailyPosterDrawNeonBackground(ctx, w, h) {
  var bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#050814');
  bg.addColorStop(.45, '#0b1025');
  bg.addColorStop(1, '#03040a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  var g1 = ctx.createRadialGradient(w*.14, h*.12, 0, w*.14, h*.12, w*.55);
  g1.addColorStop(0, 'rgba(0,212,255,.32)');
  g1.addColorStop(.38, 'rgba(0,212,255,.08)');
  g1.addColorStop(1, 'rgba(0,212,255,0)');
  ctx.fillStyle = g1; ctx.fillRect(0,0,w,h);

  var g2 = ctx.createRadialGradient(w*.88, h*.88, 0, w*.88, h*.88, w*.50);
  g2.addColorStop(0, 'rgba(57,255,20,.22)');
  g2.addColorStop(.38, 'rgba(57,255,20,.06)');
  g2.addColorStop(1, 'rgba(57,255,20,0)');
  ctx.fillStyle = g2; ctx.fillRect(0,0,w,h);

  ctx.save();
  ctx.globalAlpha = .14;
  ctx.strokeStyle = '#00d4ff';
  ctx.lineWidth = 2;
  for (var x = 0; x < w; x += 120) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x - 420, h); ctx.stroke();
  }
  for (var y = 0; y < h; y += 120) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y + 260); ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = .8;
  ctx.strokeStyle = 'rgba(0,212,255,.45)';
  ctx.lineWidth = 5;
  dailyPosterRoundRect(ctx, 72, 72, w-144, h-144, 42, false, true);
  ctx.strokeStyle = 'rgba(57,255,20,.20)';
  ctx.lineWidth = 2;
  dailyPosterRoundRect(ctx, 96, 96, w-192, h-192, 34, false, true);
  ctx.restore();
}

function dailyPosterDraw(data) {
  var canvas = document.getElementById('dailyPosterCanvas');
  if (!canvas) throw new Error('No se encontró el canvas.');
  var ctx = canvas.getContext('2d');
  var w = canvas.width, h = canvas.height;
  dailyPosterDrawNeonBackground(ctx, w, h);

  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(0,212,255,.65)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#00D4FF';
  ctx.font = '900 118px Rajdhani, Arial, sans-serif';
  ctx.fillText('M17LIV3', 180, 160);

  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(232,244,255,.85)';
  ctx.font = '700 38px Rajdhani, Arial, sans-serif';
  ctx.fillText('SERVICIO STREAMING · CARTELERA DIARIA', 188, 282);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#39FF14';
  ctx.font = '800 54px Rajdhani, Arial, sans-serif';
  ctx.fillText(String(data.date || '').toUpperCase(), w - 180, 180);
  ctx.textAlign = 'left';

  ctx.shadowColor = 'rgba(57,255,20,.55)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#E8F4FF';
  ctx.font = '900 92px Rajdhani, Arial, sans-serif';
  var cat = String(data.category || 'FÚTBOL INTERNACIONAL').toUpperCase();
  dailyPosterWrapText(ctx, cat, 180, 405, w - 360, 92, 2);
  ctx.shadowBlur = 0;

  var events = data.events || [];
  var maxEvents = Math.max(events.length, 1);
  var top = 620;
  var bottom = h - 190;
  var gap = maxEvents > 6 ? 22 : 28;
  var cardH = Math.max(180, Math.min(260, Math.floor((bottom - top - gap * (maxEvents - 1)) / maxEvents)));
  var titleFont = maxEvents > 6 ? 48 : (maxEvents > 4 ? 54 : 62);
  var metaFont = maxEvents > 6 ? 30 : 34;
  var timeFont = maxEvents > 6 ? 44 : 52;

  events.forEach(function(ev, idx){
    var y = top + idx * (cardH + gap);
    var x = 180;
    var cw = w - 360;

    ctx.save();
    ctx.fillStyle = 'rgba(9,18,39,.82)';
    ctx.strokeStyle = idx % 2 ? 'rgba(57,255,20,.32)' : 'rgba(0,212,255,.34)';
    ctx.lineWidth = 3;
    ctx.shadowColor = idx % 2 ? 'rgba(57,255,20,.22)' : 'rgba(0,212,255,.25)';
    ctx.shadowBlur = 24;
    dailyPosterRoundRect(ctx, x, y, cw, cardH, 34, true, true);
    ctx.restore();

    var timeW = ev.time ? 260 : 92;
    ctx.fillStyle = idx % 2 ? 'rgba(57,255,20,.16)' : 'rgba(0,212,255,.16)';
    ctx.strokeStyle = idx % 2 ? 'rgba(57,255,20,.35)' : 'rgba(0,212,255,.35)';
    ctx.lineWidth = 2;
    dailyPosterRoundRect(ctx, x + 34, y + 34, timeW, 74, 24, true, true);

    ctx.fillStyle = ev.time ? (idx % 2 ? '#39FF14' : '#00D4FF') : '#00D4FF';
    ctx.font = '900 '+timeFont+'px Rajdhani, Arial, sans-serif';
    ctx.fillText(ev.time || 'TV', x + 58, y + 42);

    ctx.fillStyle = '#E8F4FF';
    ctx.font = '900 '+titleFont+'px Rajdhani, Arial, sans-serif';
    var titleX = x + 34 + timeW + 34;
    var titleY = y + 36;
    var titleMaxW = cw - timeW - 112;
    dailyPosterWrapText(ctx, ev.title || '-', titleX, titleY, titleMaxW, titleFont * 1.06, cardH > 210 ? 2 : 1);

    var metaY = y + cardH - 76;
    ctx.font = '700 '+metaFont+'px Rajdhani, Arial, sans-serif';
    ctx.fillStyle = 'rgba(232,244,255,.72)';
    var meta = [];
    if (ev.tv) meta.push('📺 ' + ev.tv);
    if (ev.group) meta.push('🗂 ' + ev.group);
    if (ev.extra && ev.extra.length) meta = meta.concat(ev.extra);
    dailyPosterWrapText(ctx, meta.join('   ·   '), x + 48, metaY, cw - 96, metaFont * 1.12, 1);
  });

  ctx.fillStyle = 'rgba(232,244,255,.62)';
  ctx.font = '700 30px Rajdhani, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Imagen generada desde M17LIV3 Gestión Clientes', w/2, h - 118);
  ctx.textAlign = 'left';

  var wrap = document.getElementById('dailyPosterPreviewWrap');
  if (wrap) wrap.style.display = 'block';
}

function dailyPosterGenerate() {
  var textarea = document.getElementById('dailyPosterText');
  var raw = textarea ? textarea.value : '';
  if (!raw.trim()) {
    var current = document.getElementById('cart-texto');
    if (current && current.value.trim()) {
      raw = current.value;
      if (textarea) textarea.value = raw;
    }
  }
  if (!raw.trim()) {
    showToast('Pega primero los eventos del día', 'error');
    dailyPosterSetStatus('Pega el texto diario y vuelve a generar.', 'error');
    return;
  }

  try {
    var data = dailyPosterParse(raw);
    dailyPosterDraw(data);
    dailyPosterLastBlob = null;
    dailyPosterSetStatus('Vista previa generada. Si te gusta, pulsa “Subir a HORARIOS MUNDIAL”.', 'ok');
    showToast('Imagen generada');
  } catch(e) {
    console.error(e);
    dailyPosterSetStatus('Error al generar: ' + (e && e.message ? e.message : 'desconocido'), 'error');
    showToast('Error al generar imagen', 'error');
  }
}

function dailyPosterCanvasToBlob() {
  return new Promise(function(resolve, reject){
    var canvas = document.getElementById('dailyPosterCanvas');
    if (!canvas) { reject(new Error('No se encontró el canvas.')); return; }
    canvas.toBlob(function(blob){
      if (!blob) reject(new Error('No se pudo crear la imagen.'));
      else resolve(blob);
    }, 'image/jpeg', 0.92);
  });
}

async function uploadBlobToFixedSlot(slotKey, blob, filename) {
  var slot = fixedSlotByKey(slotKey || 'horarios_mundial');
  if (slotKey && FIXED_IMAGE_SLOT_PATHS[slotKey]) {
    slot = Object.assign({}, slot, { path: FIXED_IMAGE_SLOT_PATHS[slotKey] });
  }
  var sb = initSupabase();
  var file = new File([blob], filename || slot.path || 'imagen_actual.jpg', { type: 'image/jpeg' });
  var res = await sb.storage.from(FIXED_IMAGE_BUCKET).upload(slot.path, file, {
    cacheControl: '1',
    upsert: true,
    contentType: 'image/jpeg'
  });
  if (res.error) throw res.error;
  return fixedAppImageUrl(slot.key, true);
}

async function dailyPosterUploadToHorarios() {
  var btn = null;
  try {
    var buttons = document.querySelectorAll('.dailyPosterActions .success');
    btn = buttons && buttons.length ? buttons[0] : null;
    if (btn) { btn.disabled = true; btn.textContent = 'Subiendo...'; }

    var canvas = document.getElementById('dailyPosterCanvas');
    if (!canvas || document.getElementById('dailyPosterPreviewWrap').style.display === 'none') {
      dailyPosterGenerate();
    }

    var blob = await dailyPosterCanvasToBlob();
    dailyPosterLastBlob = blob;
    var url = await uploadBlobToFixedSlot('horarios_mundial', blob, 'imagen_actual.jpg');
    dailyPosterLastUrl = url;
    dailyPosterSetStatus('Subida correcta a HORARIOS MUNDIAL. El enlace fijo ya muestra la nueva imagen.', 'ok');
    showToast('HORARIOS MUNDIAL actualizado');
    try { loadFixedSlotImage('horarios_mundial'); } catch(e) {}
  } catch(e) {
    console.error(e);
    dailyPosterSetStatus('Error al subir: ' + (e && e.message ? e.message : 'desconocido'), 'error');
    showToast('Error al subir a Horarios Mundial', 'error');
  }
  if (btn) { btn.disabled = false; btn.textContent = 'Subir a HORARIOS MUNDIAL'; }
}
// ========== FIN GENERADOR CARTELERA DIARIA ==========



// ========== PROMPT CHATGPT CARTELERA DIARIA ==========
function dailyPromptDateText() {
  try {
    var d = new Date();
    var txt = d.toLocaleDateString('es-ES', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
    return txt.charAt(0).toUpperCase() + txt.slice(1);
  } catch(e) {
    return 'Cartelera del día';
  }
}

function dailyPromptRefreshDate() {
  var el = document.getElementById('dailyPromptDatePreview');
  if (el) el.textContent = dailyPromptDateText();
}

function dailyPromptStatus(msg, type) {
  var el = document.getElementById('dailyPromptStatus');
  if (!el) return;
  el.textContent = msg || '';
  el.className = 'dailyPromptStatus ' + (type || '');
}

function dailyPromptUseCartText() {
  var source = document.getElementById('cart-texto');
  var target = document.getElementById('dailyPromptEvents');
  if (!target) return;
  target.value = source && source.value ? source.value : '';
  if (!target.value.trim()) {
    showToast('No hay texto en la cartelera actual', 'warning');
    dailyPromptStatus('No hay texto previo. Pega los eventos manualmente.', 'error');
  } else {
    showToast('Eventos copiados al generador de prompt');
    dailyPromptStatus('Eventos listos. Pulsa “Generar prompt”.', 'ok');
  }
}

function dailyPromptBuildText(eventsText) {
  var fecha = dailyPromptDateText();
  eventsText = String(eventsText || '').trim();

  return [
    'Hazme una cartela profesional en horizontal y en 4K para mi servicio de streaming M17LIV3.',
    '',
    'ESTILO VISUAL:',
    '- Diseño premium muy neon, moderno, cinematográfico y profesional.',
    '- Formato horizontal 16:9, resolución 4K.',
    '- Fondo oscuro elegante con luces neon cyan, azul eléctrico, verde lima y pequeños brillos deportivos.',
    '- Estética de plataforma streaming / cartel deportivo profesional.',
    '- Buena jerarquía visual, legible en móvil y TV.',
    '- Texto limpio, ordenado, sin errores, sin inventar eventos.',
    '- Usa separadores finos, tarjetas o bloques para cada evento.',
    '- No sobrecargar la composición.',
    '- No poner marcas de agua.',
    '',
    'FECHA QUE DEBE APARECER EN LA CARTELA:',
    fecha,
    '',
    'CONTENIDO DE LA CARTELA:',
    eventsText,
    '',
    'REQUISITOS DE COMPOSICIÓN:',
    '- Mantén exactamente los horarios, equipos, canales y categorías que aparecen en el contenido.',
    '- Respeta emojis como ⚽, ⏰, 📺 y 🗂 si ayudan a la legibilidad.',
    '- Destaca los partidos principales con más presencia visual.',
    '- Incluye el título general “M17LIV3” de forma elegante.',
    '- Que parezca una cartela final lista para publicar en una app de streaming.',
    '- No añadas eventos que no estén escritos.',
    '- No cambies nombres de equipos, horarios ni canales.'
  ].join('\n');
}

function dailyPromptBuild() {
  dailyPromptRefreshDate();
  var eventsEl = document.getElementById('dailyPromptEvents');
  var out = document.getElementById('dailyGeneratedPrompt');
  var eventsText = eventsEl ? eventsEl.value.trim() : '';
  if (!eventsText) {
    showToast('Pega primero los eventos del día', 'error');
    dailyPromptStatus('Faltan los eventos. Solo tienes que pegar los eventos, la fecha se añade sola.', 'error');
    return;
  }
  var prompt = dailyPromptBuildText(eventsText);
  if (out) out.value = prompt;
  dailyPromptStatus('Prompt generado con la fecha automática: ' + dailyPromptDateText(), 'ok');
  showToast('Prompt generado');
}

function dailyPromptCopy() {
  var out = document.getElementById('dailyGeneratedPrompt');
  if (!out || !out.value.trim()) {
    dailyPromptBuild();
  }
  out = document.getElementById('dailyGeneratedPrompt');
  if (!out || !out.value.trim()) return;

  var text = out.value;
  var done = function(){
    dailyPromptStatus('Prompt copiado. Pégalo en ChatGPT para generar la imagen.', 'ok');
    showToast('Prompt copiado');
  };
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(done).catch(function(){
      out.focus();
      out.select();
      document.execCommand('copy');
      done();
    });
  } else {
    out.focus();
    out.select();
    document.execCommand('copy');
    done();
  }
}

function dailyPromptPreviewFinalImage(event) {
  var input = event && event.target ? event.target : document.getElementById('dailyFinalImageFile');
  var file = input && input.files ? input.files[0] : null;
  var box = document.getElementById('dailyPromptFinalPreview');
  var img = document.getElementById('dailyPromptFinalPreviewImg');
  if (!file) {
    if (box) box.style.display = 'none';
    if (img) img.removeAttribute('src');
    return;
  }
  if (!file.type || file.type.indexOf('image/') !== 0) {
    showToast('Selecciona una imagen válida', 'error');
    if (box) box.style.display = 'none';
    return;
  }
  var url = URL.createObjectURL(file);
  if (img) img.src = url;
  if (box) box.style.display = 'block';
  dailyPromptStatus('Imagen final seleccionada. Pulsa “Subir imagen final a HORARIOS MUNDIAL”.', 'ok');
}

async function dailyPromptUploadFinalImage() {
  var input = document.getElementById('dailyFinalImageFile');
  var file = input && input.files ? input.files[0] : null;
  if (!file) {
    showToast('Selecciona la imagen descargada de ChatGPT', 'error');
    dailyPromptStatus('Primero selecciona la imagen final descargada de ChatGPT.', 'error');
    return;
  }
  if (!file.type || file.type.indexOf('image/') !== 0) {
    showToast('El archivo debe ser una imagen', 'error');
    dailyPromptStatus('El archivo seleccionado no parece una imagen.', 'error');
    return;
  }

  var btn = null;
  try {
    var buttons = document.querySelectorAll('.dailyPromptFinalUpload button.success');
    btn = buttons && buttons.length ? buttons[0] : null;
    if (btn) { btn.disabled = true; btn.textContent = 'Subiendo...'; }

    var slot = fixedSlotByKey('horarios_mundial');
    var sb = initSupabase();
    var res = await sb.storage.from(FIXED_IMAGE_BUCKET).upload(slot.path, file, {
      cacheControl: '1',
      upsert: true,
      contentType: file.type || 'image/jpeg'
    });
    if (res.error) throw res.error;

    dailyPromptStatus('Imagen final subida correctamente a HORARIOS MUNDIAL.', 'ok');
    showToast('HORARIOS MUNDIAL actualizado');
    try { loadFixedSlotImage('horarios_mundial'); } catch(e) {}
  } catch(e) {
    console.error(e);
    dailyPromptStatus('Error al subir: ' + (e && e.message ? e.message : 'desconocido'), 'error');
    showToast('Error al subir imagen final', 'error');
  }
  if (btn) { btn.disabled = false; btn.textContent = 'Subir imagen final a HORARIOS MUNDIAL'; }
}

function dailyPromptClear() {
  var ok = true;
  if (typeof showConfirm === 'function') {
    // Fallback handled below because showConfirm in this app may be async/custom.
  }
  ok = confirm('¿Borrar el texto de eventos, el prompt generado y la imagen final seleccionada?');
  if (!ok) return;

  var eventsEl = document.getElementById('dailyPromptEvents');
  var out = document.getElementById('dailyGeneratedPrompt');
  var input = document.getElementById('dailyFinalImageFile');
  var preview = document.getElementById('dailyPromptFinalPreview');
  var previewImg = document.getElementById('dailyPromptFinalPreviewImg');

  if (eventsEl) eventsEl.value = '';
  if (out) out.value = '';
  if (input) input.value = '';
  if (preview) preview.style.display = 'none';
  if (previewImg) previewImg.removeAttribute('src');

  dailyPromptRefreshDate();
  dailyPromptStatus('Prompt borrado. Mañana solo pega los nuevos eventos y genera otro.', 'ok');
  showToast('Prompt borrado');
}


function eventPromptRefreshDate() {
  var el = document.getElementById('eventPromptDatePreview');
  if (el) el.textContent = dailyPromptDateText();
}

function eventPromptStatus(msg, type) {
  var el = document.getElementById('eventPromptStatus');
  if (!el) return;
  el.textContent = msg || '';
  el.className = 'dailyPromptStatus ' + (type || '');
}

function eventPromptBuildText(eventsText) {
  eventsText = String(eventsText || '').trim();
  var dateText = dailyPromptDateText();

  return [
    'Hazme una cartela profesional en horizontal y en 4K para mi servicio de streaming M17LIV3.',
    '',
    'TIPO DE CARTELA:',
    '- Cartela individual premium para un partido o evento del Mundial 2026.',
    '- Debe estar centrada únicamente en el evento o eventos que aparecen abajo.',
    '- No añadas otros partidos ni información que no esté escrita.',
    '',
    'ESTILO VISUAL:',
    '- Diseño premium muy neon, moderno, cinematográfico y deportivo.',
    '- Formato horizontal 16:9, resolución 4K.',
    '- Fondo oscuro elegante con luces neon cyan, azul eléctrico, verde lima y brillos deportivos.',
    '- Composición potente, clara y legible en móvil y TV.',
    '- Usa energía visual de gran partido: estadio, focos, partículas, ambiente mundialista y tensión deportiva.',
    '- Puedes inspirarte en colores de las selecciones/equipos, sin usar logos oficiales si no están adjuntos.',
    '- Texto limpio, grande, ordenado y sin errores.',
    '- No poner marcas de agua.',
    '',
    'FECHA QUE DEBE APARECER EN LA CARTELA:',
    dateText,
    '',
    'CONTENIDO DEL EVENTO:',
    eventsText,
    '',
    'REQUISITOS DE COMPOSICIÓN:',
    '- Mantén exactamente los horarios, equipos, canales y carpetas/categorías que aparecen en el contenido.',
    '- Respeta emojis como ⚽, ⏰, 📺 y 🗂 si ayudan a la legibilidad.',
    '- Destaca el partido o evento principal con mucha presencia visual.',
    '- La hora debe verse claramente.',
    '- El canal debe aparecer de forma limpia debajo o en una tarjeta secundaria.',
    '- La carpeta/categoría debe aparecer como etiqueta inferior o bloque pequeño.',
    '- Incluye el título general “M17LIV3” de forma elegante.',
    '- Que parezca una cartela final lista para publicar en una app de streaming.',
    '- No añadas eventos que no estén escritos.',
    '- No cambies nombres de equipos, horarios, canales ni carpetas.'
  ].join('\n');
}

function eventPromptBuild() {
  var eventsEl = document.getElementById('eventPromptEvents');
  var out = document.getElementById('eventPromptGenerated');
  var eventsText = eventsEl ? eventsEl.value.trim() : '';

  eventPromptRefreshDate();

  if (!eventsText) {
    showToast('Pega el texto del evento primero', 'error');
    eventPromptStatus('Falta el texto del evento. Pega hora, partido, canal y carpeta.', 'error');
    return;
  }

  var prompt = eventPromptBuildText(eventsText);
  if (out) out.value = prompt;
  eventPromptStatus('Prompt de evento generado. Cópialo y pégalo en ChatGPT.', 'ok');
  showToast('Prompt generado');
}

function eventPromptCopy() {
  var out = document.getElementById('eventPromptGenerated');
  if (!out || !out.value.trim()) {
    eventPromptBuild();
  }
  out = document.getElementById('eventPromptGenerated');
  if (!out || !out.value.trim()) return;

  var text = out.value;
  var done = function(){
    eventPromptStatus('Prompt copiado. Pégalo en ChatGPT para crear la cartela del evento.', 'ok');
    showToast('Prompt copiado');
  };

  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(done).catch(function(){
      out.focus();
      out.select();
      document.execCommand('copy');
      done();
    });
  } else {
    out.focus();
    out.select();
    document.execCommand('copy');
    done();
  }
}


function eventPromptPreviewFinalImage(event) {
  var input = event && event.target ? event.target : document.getElementById('eventFinalImageFile');
  var file = input && input.files ? input.files[0] : null;
  var box = document.getElementById('eventPromptFinalPreview');
  var img = document.getElementById('eventPromptFinalPreviewImg');
  if (!file) {
    if (box) box.style.display = 'none';
    if (img) img.removeAttribute('src');
    return;
  }
  if (!file.type || file.type.indexOf('image/') !== 0) {
    showToast('Selecciona una imagen válida', 'error');
    if (box) box.style.display = 'none';
    eventPromptStatus('El archivo seleccionado no parece una imagen.', 'error');
    return;
  }
  var url = URL.createObjectURL(file);
  if (img) img.src = url;
  if (box) box.style.display = 'block';
  eventPromptStatus('Imagen final seleccionada. Pulsa “Subir imagen final a EVENTO DEL DÍA”.', 'ok');
}

async function eventPromptUploadFinalImage() {
  var input = document.getElementById('eventFinalImageFile');
  var file = input && input.files ? input.files[0] : null;
  if (!file) {
    showToast('Selecciona la imagen descargada de ChatGPT', 'error');
    eventPromptStatus('Primero selecciona la imagen final descargada de ChatGPT.', 'error');
    return;
  }
  if (!file.type || file.type.indexOf('image/') !== 0) {
    showToast('El archivo debe ser una imagen', 'error');
    eventPromptStatus('El archivo seleccionado no parece una imagen.', 'error');
    return;
  }

  var btn = null;
  try {
    var buttons = document.querySelectorAll('.eventPromptBox .dailyPromptFinalUpload button.success');
    btn = buttons && buttons.length ? buttons[0] : null;
    if (btn) { btn.disabled = true; btn.textContent = 'Subiendo...'; }

    if (!CART_IMGBB_KEY || !CART_BIN_ID || !CART_KEY) {
      throw new Error('Falta configuración de Cartelera del día');
    }

    var formData = new FormData();
    formData.append('image', file);
    var res = await fetch('https://api.imgbb.com/1/upload?key=' + CART_IMGBB_KEY, {
      method: 'POST',
      body: formData
    });
    var data = await res.json();
    if (!data || !data.success || !data.data || !data.data.url) {
      throw new Error('ImgBB no devolvió enlace de imagen');
    }

    var url = data.data.url;

    var r2 = await fetch('https://api.jsonbin.io/v3/b/' + CART_BIN_ID + '/latest', {
      headers: { 'X-Master-Key': CART_KEY, 'X-Access-Key': CART_KEY }
    });
    var d2 = await r2.json();
    var rec2 = d2.record || {};
    rec2.imagen_dia = url;

    var putRes = await fetch('https://api.jsonbin.io/v3/b/' + CART_BIN_ID, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Master-Key': CART_KEY, 'X-Access-Key': CART_KEY },
      body: JSON.stringify(rec2)
    });
    if (!putRes.ok) throw new Error('Imagen subida, pero no se pudo publicar en Evento del día');

    var linkEl = document.getElementById('cart-img-link');
    var resultEl = document.getElementById('cart-imgbb-result');
    var previewEl = document.getElementById('cart-preview-img');
    if (linkEl) linkEl.textContent = url;
    if (resultEl) resultEl.style.display = 'block';
    if (previewEl) previewEl.src = url;

    try { cartUpdatePreview(rec2); } catch(e) {}

    eventPromptStatus('Imagen final publicada correctamente como EVENTO DEL DÍA.', 'ok');
    showToast('EVENTO DEL DÍA actualizado');
  } catch (e) {
    showToast('Error al subir imagen final', 'error');
    eventPromptStatus('No se pudo publicar en Evento del día: ' + (e && e.message ? e.message : 'error'), 'error');
  }
  if (btn) { btn.disabled = false; btn.textContent = 'Subir imagen final a EVENTO DEL DÍA'; }
}

function eventPromptClear() {
  if (!confirm('¿Borrar el texto del evento, el prompt generado y la imagen final seleccionada?')) return;
  ['eventPromptEvents','eventPromptGenerated','eventFinalImageFile'].forEach(function(id){
    var el = document.getElementById(id);
    if (el) el.value = '';
  });
  var box = document.getElementById('eventPromptFinalPreview');
  var img = document.getElementById('eventPromptFinalPreviewImg');
  if (box) box.style.display = 'none';
  if (img) img.removeAttribute('src');
  eventPromptRefreshDate();
  eventPromptStatus('Texto borrado. Pega un nuevo evento cuando quieras.', 'ok');
  showToast('Prompt borrado');
}




function extraPromptDateText() { return dailyPromptDateText(); }

function extraPromptRefreshDate() {
  var el = document.getElementById('extraPromptDatePreview');
  if (el) el.textContent = extraPromptDateText();
}

function extraPromptStatus(msg, type) {
  var el = document.getElementById('extraPromptStatus');
  if (!el) return;
  el.textContent = msg || '';
  el.className = 'dailyPromptStatus ' + (type || '');
}

function extraPromptTypeLabel(type) {
  var labels = {
    final: 'Final / semifinal premium',
    multi: 'Cartelera de varios partidos',
    destacado: 'Evento destacado del día',
    pelicula: 'Película recomendada',
    serie: 'Serie recomendada',
    whatsapp: 'Texto corto WhatsApp / Telegram'
  };
  return labels[type] || labels.final;
}

function extraPromptPlaceholder(type) {
  if (type === 'final') return 'Ej:\n⏰ 21:00 – Mundial 2026: España 🆚 Portugal\n📺 LA 1 / DAZN Mundial\n🗂 TDT / MUNDIAL 2026 / UEFA TV\n\nPuedes añadir si es FINAL o SEMIFINAL.';
  if (type === 'multi') return 'Ej:\n⚽ FÚTBOL INTERNACIONAL\n⏰ 18:00 – Mundial 2026: Francia 🆚 Marruecos\n📺 DAZN Mundial\n🗂 MUNDIAL 2026 / UEFA TV\n\n⏰ 21:00 – Mundial 2026: España 🆚 Portugal\n📺 LA 1 / DAZN Mundial\n🗂 MUNDIAL 2026 / UEFA TV';
  if (type === 'destacado') return 'Ej:\nEvento destacado: España vs Portugal\nHora: 21:00\nCanal: LA 1 / DAZN Mundial\nCarpeta: TDT / MUNDIAL 2026 / UEFA TV';
  if (type === 'pelicula') return 'Ej:\nTítulo: Interestellar\nGénero: Ciencia ficción\nPoster/imagen: adjuntaré imagen o usa visual cinematográfico\nMensaje: película recomendada de la noche\nPlataforma/carpeta: Cine / Recomendadas';
  if (type === 'serie') return 'Ej:\nTítulo: The Last of Us\nTemporada: 1\nGénero: Drama / aventura\nPoster/imagen: adjuntaré imagen o usa visual cinematográfico\nMensaje: serie recomendada para hoy\nPlataforma/carpeta: Series / Recomendadas';
  if (type === 'whatsapp') return 'Ej:\nEspaña vs Portugal, 21:00, LA 1 / DAZN Mundial. Quiero avisar a mis clientes de forma breve y premium.';
  return 'Pega aquí la información base.';
}

function extraPromptTypeChanged() {
  var typeEl = document.getElementById('extraPromptType');
  var input = document.getElementById('extraPromptInput');
  var type = typeEl ? typeEl.value : 'final';
  if (input && !input.value.trim()) input.placeholder = extraPromptPlaceholder(type);
  extraPromptRefreshDate();
  extraPromptStatus('Tipo seleccionado: ' + extraPromptTypeLabel(type) + '.', 'ok');
}

function extraPromptBuildText(type, info) {
  info = String(info || '').trim();
  var fecha = extraPromptDateText();
  var commonHeader = 'Hazme una cartela profesional en horizontal y en 4K para mi servicio de streaming M17LIV3.';

  if (type === 'final') {
    return [
      commonHeader, '',
      'TIPO DE CARTELA:',
      '- Cartela individual premium para una semifinal o final del Mundial 2026.',
      '- Debe transmitir partido histórico, emoción, tensión y sensación de gran evento.',
      '- No añadas otros partidos ni información que no esté escrita.', '',
      'IMAGEN / VISUAL PRINCIPAL:',
      '- La cartela debe incluir una imagen principal potente y protagonista.',
      '- Si adjunto una imagen, poster o referencia visual, úsala como base principal y respeta su identidad visual.',
      '- Si no adjunto imagen, crea un visual cinematográfico y deportivo original, con ambiente de gran partido.',
      '- La imagen debe tener mucho peso visual, no ser solo un fondo decorativo.', '',
      'ESTILO VISUAL:',
      '- Diseño premium muy neon, cinematográfico, deportivo y épico.',
      '- Formato horizontal 16:9, resolución 4K.',
      '- Fondo oscuro elegante con luces neon cyan, azul eléctrico y verde lima.',
      '- Puede incluir estadio, focos, partículas, humo y atmósfera de gran final.',
      '- Composición potente, clara y legible en móvil y TV.',
      '- Texto limpio, grande, ordenado y sin errores.',
      '- No poner marcas de agua.', '',
      'FECHA / CONTEXTO:', fecha, '',
      'CONTENIDO DEL EVENTO:', info, '',
      'REQUISITOS DE COMPOSICIÓN:',
      '- Destaca muchísimo los equipos o protagonistas del partido.',
      '- La hora debe verse claramente.',
      '- El canal y la carpeta deben aparecer como bloques secundarios limpios.',
      '- Integra la imagen principal con el resto del diseño usando degradados y sombras.',
      '- Incluye “M17LIV3” de forma elegante.',
      '- No cambies nombres, horarios, canales ni carpetas.'
    ].join('\n');
  }

  if (type === 'multi') {
    return [
      commonHeader, '',
      'TIPO DE CARTELA:',
      '- Cartela premium de varios partidos o eventos.',
      '- Debe recoger exactamente los eventos escritos abajo.',
      '- No añadas partidos ni información que no esté escrita.', '',
      'IMAGEN / VISUAL PRINCIPAL:',
      '- La cartela debe incluir un visual principal potente relacionado con fútbol internacional o con los eventos del día.',
      '- Si adjunto una imagen o referencia visual, úsala como base principal del diseño.',
      '- Si no adjunto imagen, crea un visual deportivo premium original con ambiente de competición internacional.',
      '- La imagen debe integrarse con el listado de eventos y no quedar como un simple fondo vacío.', '',
      'ESTILO VISUAL:',
      '- Diseño premium de plataforma streaming, moderno y muy visual.',
      '- Formato horizontal 16:9, resolución 4K.',
      '- Fondo oscuro elegante con luces cyan, azul eléctrico y verde lima.',
      '- Jerarquía visual clara con tarjetas o bloques por evento.',
      '- Legible en móvil y TV.',
      '- Texto limpio, ordenado y sin errores.',
      '- No poner marcas de agua.', '',
      'FECHA / CONTEXTO:', fecha, '',
      'CONTENIDO DE LA CARTELA:', info, '',
      'REQUISITOS DE COMPOSICIÓN:',
      '- Mantén exactamente los horarios, partidos, canales y carpetas escritos.',
      '- No añadas eventos nuevos.',
      '- Incluye “M17LIV3” como título elegante.',
      '- Integra la imagen/visual principal con el resto de bloques usando degradados y sombras.',
      '- Que la composición parezca una cartelera final profesional lista para publicar.'
    ].join('\n');
  }

  if (type === 'destacado') {
    return [
      commonHeader, '',
      'TIPO DE CARTELA:',
      '- Cartela premium de evento destacado del día.',
      '- Debe centrarse únicamente en el evento o partido escrito abajo.',
      '- No añadas otra información que no esté indicada.', '',
      'IMAGEN / VISUAL PRINCIPAL:',
      '- La cartela debe incluir una imagen principal protagonista.',
      '- Si adjunto una imagen, poster o referencia visual, úsala como base principal del diseño.',
      '- Si no adjunto imagen, crea un visual premium original inspirado en el evento destacado.',
      '- La imagen debe tener mucha presencia y reforzar el carácter especial del evento.', '',
      'ESTILO VISUAL:',
      '- Diseño premium, potente, limpio y muy visual.',
      '- Formato horizontal 16:9, resolución 4K.',
      '- Fondo oscuro con neón deportivo, focos, partículas y atmósfera elegante.',
      '- La hora debe verse muy clara.',
      '- El canal y la carpeta deben mostrarse como bloques secundarios limpios.',
      '- Texto grande, claro y sin errores.',
      '- No poner marcas de agua.', '',
      'FECHA / CONTEXTO:', fecha, '',
      'CONTENIDO DEL EVENTO DESTACADO:', info, '',
      'REQUISITOS DE COMPOSICIÓN:',
      '- El evento debe ser el centro absoluto de la composición.',
      '- Integra la imagen principal con degradados, sombras y bloques premium.',
      '- Incluye “M17LIV3” de forma elegante.',
      '- No cambies nombres, hora, canal ni carpeta.',
      '- Que parezca una cartela final lista para publicar en la app.'
    ].join('\n');
  }

  if (type === 'pelicula') {
    return [
      commonHeader, '',
      'TIPO DE CARTELA:',
      '- Cartela premium de película recomendada.',
      '- Debe parecer una recomendación de streaming elegante, moderna y lista para publicar.',
      '- No inventes datos que no aparezcan abajo.', '',
      'IMAGEN / POSTER:',
      '- La cartela debe incluir una imagen principal o póster como protagonista visual.',
      '- Si adjunto una imagen, póster o portada, úsala como referencia principal y respeta su identidad visual.',
      '- Si no adjunto imagen, crea un visual cinematográfico original inspirado en el género y en la información de la película.',
      '- La imagen debe ocupar una parte importante de la composición, no ser solo un fondo decorativo.', '',
      'ESTILO VISUAL:',
      '- Diseño cinematográfico premium, oscuro, moderno y neon.',
      '- Formato horizontal 16:9, resolución 4K.',
      '- Fondo elegante con luces cyan, azul eléctrico, verde lima y atmósfera de cine.',
      '- Composición limpia, con título grande, detalles ordenados e imagen bien integrada.',
      '- Puede tener estética de póster de película, sin usar logos oficiales si no están adjuntos.',
      '- Texto limpio, legible en móvil y TV, sin errores.',
      '- No poner marcas de agua.', '',
      'FECHA / CONTEXTO:', fecha, '',
      'INFORMACIÓN DE LA PELÍCULA:', info, '',
      'REQUISITOS DE COMPOSICIÓN:',
      '- Incluye “PELÍCULA RECOMENDADA” de forma elegante.',
      '- Incluye el título general “M17LIV3”.',
      '- Destaca el título de la película.',
      '- Si hay género, plataforma, carpeta o mensaje, ordénalos en bloques secundarios.',
      '- Integra la imagen/poster con degradados, sombras y tarjetas limpias.',
      '- No inventes sinopsis larga si no está escrita.',
      '- Que parezca una recomendación final lista para publicar en una app de streaming.'
    ].join('\n');
  }

  if (type === 'serie') {
    return [
      commonHeader, '',
      'TIPO DE CARTELA:',
      '- Cartela premium de serie recomendada.',
      '- Debe parecer una recomendación de streaming elegante, moderna y lista para publicar.',
      '- No inventes datos que no aparezcan abajo.', '',
      'IMAGEN / POSTER:',
      '- La cartela debe incluir una imagen principal o póster como protagonista visual.',
      '- Si adjunto una imagen, póster o portada, úsala como referencia principal y respeta su identidad visual.',
      '- Si no adjunto imagen, crea un visual cinematográfico original inspirado en el género y en la información de la serie.',
      '- La imagen debe verse protagonista e integrada con el diseño de plataforma streaming.', '',
      'ESTILO VISUAL:',
      '- Diseño premium cinematográfico, oscuro, moderno y neon.',
      '- Formato horizontal 16:9, resolución 4K.',
      '- Fondo elegante con luces cyan, azul eléctrico, verde lima y ambiente de serie exclusiva.',
      '- Composición limpia, con título grande, detalles ordenados e imagen bien integrada.',
      '- Texto limpio, legible en móvil y TV, sin errores.',
      '- No poner marcas de agua.', '',
      'FECHA / CONTEXTO:', fecha, '',
      'INFORMACIÓN DE LA SERIE:', info, '',
      'REQUISITOS DE COMPOSICIÓN:',
      '- Incluye “SERIE RECOMENDADA” de forma elegante.',
      '- Incluye el título general “M17LIV3”.',
      '- Destaca el título de la serie.',
      '- Si hay temporada, género, plataforma, carpeta o mensaje, ordénalos en bloques secundarios.',
      '- Integra la imagen/poster con degradados, sombras y tarjetas limpias.',
      '- No inventes sinopsis larga si no está escrita.',
      '- Que parezca una recomendación final lista para publicar en una app de streaming.'
    ].join('\n');
  }

  if (type === 'whatsapp') {
    return [
      'Redacta un texto corto para WhatsApp o Telegram para mis clientes de M17LIV3.', '',
      'OBJETIVO:',
      '- Avisar de forma breve, clara y atractiva.',
      '- Tono profesional, cercano y premium.',
      '- No hacerlo demasiado largo.',
      '- No inventar datos que no estén escritos.',
      '- Puede usar emojis con moderación.', '',
      'FECHA DE REFERENCIA:', fecha, '',
      'INFORMACIÓN BASE:', info, '',
      'FORMATO DE SALIDA:',
      '- Dame 3 versiones diferentes.',
      '- Una versión elegante.',
      '- Una versión más comercial.',
      '- Una versión muy corta tipo aviso rápido.'
    ].join('\n');
  }
  return info;
}

function extraPromptBuild() {
  var typeEl = document.getElementById('extraPromptType');
  var input = document.getElementById('extraPromptInput');
  var out = document.getElementById('extraPromptGenerated');
  var type = typeEl ? typeEl.value : 'final';
  var info = input ? input.value.trim() : '';
  extraPromptRefreshDate();
  if (!info) {
    showToast('Pega la información base primero', 'error');
    extraPromptStatus('Falta la información base. Pega los datos y vuelve a generar.', 'error');
    return;
  }
  var prompt = extraPromptBuildText(type, info);
  if (out) out.value = prompt;
  extraPromptStatus('Prompt extra generado: ' + extraPromptTypeLabel(type) + '.', 'ok');
  showToast('Prompt generado');
}

function extraPromptCopy() {
  var out = document.getElementById('extraPromptGenerated');
  if (!out || !out.value.trim()) extraPromptBuild();
  out = document.getElementById('extraPromptGenerated');
  if (!out || !out.value.trim()) return;
  var text = out.value;
  var done = function(){ extraPromptStatus('Prompt copiado. Pégalo en ChatGPT.', 'ok'); showToast('Prompt copiado'); };
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(done).catch(function(){ out.focus(); out.select(); document.execCommand('copy'); done(); });
  } else {
    out.focus(); out.select(); document.execCommand('copy'); done();
  }
}

function extraPromptClear() {
  if (!confirm('¿Borrar la información base y el prompt extra generado?')) return;
  ['extraPromptInput','extraPromptGenerated'].forEach(function(id){ var el = document.getElementById(id); if (el) el.value = ''; });
  extraPromptTypeChanged();
  extraPromptStatus('Prompt extra borrado. Elige tipo y pega nueva información cuando quieras.', 'ok');
  showToast('Prompt borrado');
}

// ========== FIN PROMPT CHATGPT CARTELERA DIARIA ==========

// ========== FIN CARTELERA ADMIN ==========


// ========== PLANTILLAS PELICULAS ADMIN ==========
var MOVIE_TPL_TMDB_KEY = CONFIG.tmdbKey || '';
var MOVIE_TPL_IMGBB_KEY = CONFIG.templateImgBBKey || CONFIG.cartImgBBKey || '';
var movieTplInitialized = false;
var movieTplCanvas = null;
var movieTplCtx = null;
var movieTplW = 1600;
var movieTplH = 900;
var movieTplPosterImg = null;
var movieTplDebounceTimer = null;
var movieTplState = {
  title: 'TITULO DE LA PELICULA',
  genre: 'GENERO',
  rating: '0.0',
  duration: '00',
  synopsis: 'Escribe aqui la sinopsis de la pelicula. Tambien puedes buscar en TMDB para rellenar automaticamente titulo, genero, puntuacion, duracion, portada y descripcion.',
  posterUrl: '',
  posterZoom: 100,
  posterOffsetX: 0,
  posterOffsetY: 0
};

function openMovieTemplates() {
  closeSheet('menuSheet','menuOverlay');
  movieTplInit();
  openSheet('movieTplSheet','movieTplOverlay');
  setTimeout(function(){ movieTplDraw(); movieTplRenderFixedPreviews(); }, 80);
}

function movieTplInit() {
  if (movieTplInitialized) return;
  movieTplRemoveUnusedLogoPanel();
  movieTplCanvas = document.getElementById('tplCanvas');
  if (!movieTplCanvas) return;
  movieTplCtx = movieTplCanvas.getContext('2d');
  movieTplW = movieTplCanvas.width;
  movieTplH = movieTplCanvas.height;

  var searchBtn = document.getElementById('tplSearchBtn');
  var searchInput = document.getElementById('tplSearchInput');
  if (searchBtn) searchBtn.addEventListener('click', movieTplDoSearch);
  if (searchInput) searchInput.addEventListener('keydown', function(e){ if(e.key === 'Enter') movieTplDoSearch(); });

  ['tplTitle','tplGenre','tplRating','tplDuration','tplSynopsis','tplPosterUrl'].forEach(function(id){
    var el = document.getElementById(id);
    if (el) el.addEventListener('input', movieTplSyncStateFromInputsDebounced);
  });

  var zoom = document.getElementById('tplPosterZoom');
  var offX = document.getElementById('tplPosterOffsetX');
  var offY = document.getElementById('tplPosterOffsetY');
  var reset = document.getElementById('tplPosterResetBtn');
  if (zoom) zoom.addEventListener('input', function(){
    movieTplState.posterZoom = parseFloat(zoom.value);
    document.getElementById('tplPosterZoomVal').textContent = zoom.value;
    movieTplDraw();
  });
  if (offX) offX.addEventListener('input', function(){ movieTplState.posterOffsetX = parseFloat(offX.value); movieTplDraw(); });
  if (offY) offY.addEventListener('input', function(){ movieTplState.posterOffsetY = parseFloat(offY.value); movieTplDraw(); });
  if (reset) reset.addEventListener('click', function(){ movieTplResetPosterAdjust(); movieTplDraw(); });

  var downloadBtn = document.getElementById('tplDownloadBtn');
  var uploadBtn1 = document.getElementById('tplUploadFixed1Btn');
  var uploadBtn2 = document.getElementById('tplUploadFixed2Btn');
  var uploadBtn3 = document.getElementById('tplUploadFixed3Btn');
  if (downloadBtn) downloadBtn.onclick = movieTplDownloadPng;
  if (uploadBtn1) uploadBtn1.onclick = function(){ movieTplUploadToFixed('pelicula_1', this); };
  if (uploadBtn2) uploadBtn2.onclick = function(){ movieTplUploadToFixed('pelicula_2', this); };
  if (uploadBtn3) uploadBtn3.onclick = function(){ movieTplUploadToFixed('pelicula_3', this); };

  movieTplFillInputsFromState();
  movieTplDraw();
  movieTplInitialized = true;
}

document.addEventListener('DOMContentLoaded', movieTplInit);

function movieTplRemoveUnusedLogoPanel() {
  var root = document.getElementById('movieTplSheet');
  if (!root) return;

  Array.prototype.slice.call(root.querySelectorAll('.movieTplPanel')).forEach(function(panel){
    var text = (panel.textContent || '').replace(/\s+/g, ' ').trim().toUpperCase();
    if (text.indexOf('SUBIR LOGO PNG') !== -1 || /^LOGO(?:\s|$)/.test(text)) {
      panel.remove();
    }
  });

  ['tplLogoFile', 'tplLogoPreviewSmall'].forEach(function(id){
    var el = document.getElementById(id);
    if (!el) return;
    var panel = el.closest ? el.closest('.movieTplPanel') : null;
    if (panel) panel.remove();
    else el.remove();
  });

  try { localStorage.removeItem('m17liv3_movie_template_logo_dataurl'); } catch (err) {}
}

function movieTplFillInputsFromState() {
  var map = {
    tplTitle: 'title', tplGenre: 'genre', tplRating: 'rating', tplDuration: 'duration', tplSynopsis: 'synopsis', tplPosterUrl: 'posterUrl'
  };
  Object.keys(map).forEach(function(id){
    var el = document.getElementById(id);
    if (el) el.value = movieTplState[map[id]] || '';
  });
}

function movieTplResetAll() {
  movieTplState.title = 'TITULO DE LA PELICULA';
  movieTplState.genre = 'GENERO';
  movieTplState.rating = '0.0';
  movieTplState.duration = '00';
  movieTplState.synopsis = 'Escribe aqui la sinopsis de la pelicula. Tambien puedes buscar en TMDB para rellenar automaticamente titulo, genero, puntuacion, duracion, portada y descripcion.';
  movieTplState.posterUrl = '';
  movieTplPosterImg = null;
  movieTplFillInputsFromState();
  movieTplResetPosterAdjust();
  var results = document.getElementById('tplSearchResults');
  var gallery = document.getElementById('tplPosterGallery');
  var label = document.getElementById('tplPosterGalleryLabel');
  var linkBox = document.getElementById('tplLinkBox');
  if(results) results.innerHTML = '';
  if(gallery) gallery.innerHTML = '';
  if(label) label.style.display = 'none';
  if(linkBox) { linkBox.textContent = ''; linkBox.classList.remove('show'); }
  var copyBtn = document.getElementById('tplCopyBtn');
  if(copyBtn) { copyBtn.disabled = true; delete copyBtn.dataset.link; }
  movieTplSetStatus('Plantilla limpia', 'ok');
  movieTplDraw();
}

function movieTplLoadImage(src, crossOrigin) {
  return new Promise(function(resolve, reject){
    var img = new Image();
    if (crossOrigin) img.crossOrigin = 'anonymous';
    img.onload = function(){ resolve(img); };
    img.onerror = function(e){ reject(e); };
    img.src = src;
  });
}

function movieTplEsc(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function movieTplRoundRect(ctx, x, y, w, h, r){
  ctx.beginPath();
  ctx.moveTo(x+r, y);
  ctx.arcTo(x+w, y, x+w, y+h, r);
  ctx.arcTo(x+w, y+h, x, y+h, r);
  ctx.arcTo(x, y+h, x, y, r);
  ctx.arcTo(x, y, x+w, y, r);
  ctx.closePath();
}

function movieTplWrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines){
  var words = String(text || '').split(/\s+/).filter(Boolean);
  var line = '';
  var lines = [];
  for (var n=0; n<words.length; n++){
    var testLine = line + words[n] + ' ';
    if (ctx.measureText(testLine).width > maxWidth && n > 0){
      lines.push(line.trim());
      line = words[n] + ' ';
    } else {
      line = testLine;
    }
  }
  lines.push(line.trim());
  if (maxLines && lines.length > maxLines){
    lines = lines.slice(0, maxLines);
    var last = lines[maxLines-1];
    while (ctx.measureText(last + '...').width > maxWidth && last.length > 0){ last = last.slice(0,-1); }
    lines[maxLines-1] = last.trim() + '...';
  }
  lines.forEach(function(l, i){ ctx.fillText(l, x, y + i*lineHeight); });
  return lines.length;
}

function movieTplDraw(){
  if(!movieTplCtx) return;
  var ctx = movieTplCtx, W = movieTplW, H = movieTplH;
  ctx.save();
  ctx.clearRect(0,0,W,H);
  ctx.restore();

  movieTplDrawDots(W-285, 48, 215, 150);
  movieTplDrawPoster();
  movieTplDrawTextContent();
  movieTplDrawNeonFrame();
}

function movieTplDrawDots(x0,y0,w,h){
  var ctx = movieTplCtx;
  ctx.save();
  ctx.fillStyle = 'rgba(34,211,238,0.18)';
  var gap = 24;
  for(var x=x0; x<x0+w; x+=gap){
    for(var y=y0; y<y0+h; y+=gap){
      ctx.beginPath(); ctx.arc(x,y,1.6,0,Math.PI*2); ctx.fill();
    }
  }
  ctx.restore();
}

function movieTplDrawNeonFrame(){
  var ctx = movieTplCtx, W = movieTplW, H = movieTplH;
  ctx.save();
  var accent = ctx.createLinearGradient(62,0,330,0);
  accent.addColorStop(0,'#22d3ee');
  accent.addColorStop(1,'#a3e635');
  ctx.strokeStyle = accent;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(62, H-36);
  ctx.lineTo(300, H-36);
  ctx.stroke();

  var topAccent = ctx.createLinearGradient(W-470,0,W-76,0);
  topAccent.addColorStop(0,'rgba(34,211,238,0)');
  topAccent.addColorStop(1,'rgba(163,230,53,0.80)');
  ctx.strokeStyle = topAccent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W-470,91);
  ctx.lineTo(W-76,91);
  ctx.stroke();
  ctx.restore();
}

function movieTplDrawPoster(){
  var ctx = movieTplCtx;
  var h = 760, w = h * (2/3), x = 58, y = 70, r = 30;
  ctx.save();
  movieTplRoundRect(ctx, x-4, y-4, w+8, h+8, r+4);
  var grad = ctx.createLinearGradient(x,y,x+w,y+h);
  grad.addColorStop(0,'rgba(34,211,238,0.95)');
  grad.addColorStop(0.55,'rgba(34,211,238,0.42)');
  grad.addColorStop(1,'rgba(163,230,53,0.92)');
  ctx.strokeStyle = grad;
  ctx.lineWidth = 3;
  ctx.shadowColor = 'rgba(0,0,0,0.82)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 18;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  movieTplRoundRect(ctx, x, y, w, h, r);
  ctx.clip();
  if (movieTplPosterImg){
    ctx.fillStyle = '#0d1422'; ctx.fillRect(x,y,w,h);
    var ir = movieTplPosterImg.width / movieTplPosterImg.height;
    var tr = w / h;
    var sw, sh;
    if (ir > tr){ sh = movieTplPosterImg.height; sw = sh * tr; }
    else { sw = movieTplPosterImg.width; sh = sw / tr; }
    var zoom = (movieTplState.posterZoom || 100) / 100;
    sw = sw / zoom; sh = sh / zoom;
    var drawW = w, drawH = h;
    if (sw > movieTplPosterImg.width){ var ratioW = movieTplPosterImg.width / sw; sw = movieTplPosterImg.width; drawW = w * ratioW; }
    if (sh > movieTplPosterImg.height){ var ratioH = movieTplPosterImg.height / sh; sh = movieTplPosterImg.height; drawH = h * ratioH; }
    var maxOffX = movieTplPosterImg.width - sw;
    var maxOffY = movieTplPosterImg.height - sh;
    var sx = (movieTplPosterImg.width - sw) / 2;
    var sy = (movieTplPosterImg.height - sh) / 2;
    sx += (movieTplState.posterOffsetX || 0) / 100 * (maxOffX / 2);
    sy += (movieTplState.posterOffsetY || 0) / 100 * (maxOffY / 2);
    sx = Math.max(0, Math.min(maxOffX, sx));
    sy = Math.max(0, Math.min(maxOffY, sy));
    var dx = x + (w - drawW)/2;
    var dy = y + (h - drawH)/2;
    ctx.drawImage(movieTplPosterImg, sx, sy, sw, sh, dx, dy, drawW, drawH);
  } else {
    ctx.fillStyle = 'rgba(13,20,34,0.94)'; ctx.fillRect(x,y,w,h);
    ctx.strokeStyle = '#3a4a66'; ctx.lineWidth = 4;
    var ix = x+w/2-65, iy = y+h/2-130, isz=130;
    movieTplRoundRect(ctx, ix, iy, isz, isz, 14); ctx.stroke();
    ctx.beginPath(); ctx.arc(ix+isz*.7, iy+isz*.3, 10, 0, Math.PI*2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ix+15, iy+isz-20); ctx.lineTo(ix+isz*.4, iy+isz*.55); ctx.lineTo(ix+isz*.6, iy+isz*.75); ctx.lineTo(ix+isz*.8, iy+isz*.45); ctx.lineTo(ix+isz-15, iy+isz-20); ctx.stroke();
    ctx.fillStyle = '#5a6a85'; ctx.font = '700 36px Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('PORTADA', x+w/2, y+h/2+90); ctx.textAlign = 'left';
  }
  ctx.restore();
}

function movieTplDrawTextContent(){
  var ctx = movieTplCtx, W = movieTplW;
  var leftX = 620;
  var contentW = W-leftX-76;
  ctx.textBaseline = 'alphabetic';

  /* Etiqueta editorial compacta para no competir con el titulo. */
  ctx.save();
  movieTplRoundRect(ctx, leftX, 63, 395, 56, 28);
  ctx.fillStyle = 'rgba(7,18,29,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(34,211,238,0.52)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.fillStyle = '#22d3ee';
  ctx.arc(leftX+28, 91, 6, 0, Math.PI*2);
  ctx.fill();
  ctx.fillStyle = '#dffaff';
  ctx.font = '800 22px Arial, sans-serif';
  ctx.fillText('PELÍCULA RECOMENDADA', leftX+48, 99);
  ctx.restore();

  var topLine = ctx.createLinearGradient(leftX+425,0,W-76,0);
  topLine.addColorStop(0,'rgba(34,211,238,0.12)');
  topLine.addColorStop(1,'rgba(163,230,53,0.72)');
  ctx.strokeStyle = topLine;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(leftX+425,91);
  ctx.lineTo(W-76,91);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.70)';
  ctx.shadowBlur = 14;
  ctx.font = '900 67px Arial, sans-serif';
  var titleText = (movieTplState.title || 'TITULO DE LA PELICULA').toUpperCase();
  movieTplWrapText(ctx, titleText, leftX, 218, contentW, 75, 2);
  ctx.shadowBlur = 0;

  var metaY = 365;
  var genreText = (movieTplState.genre || 'GENERO').toUpperCase();
  var padX = 24, pillH = 52;
  var metaGap = 18, ratingW = 178, durationW = 190;
  var maxGenreW = contentW - ratingW - durationW - metaGap*2;
  var maxGenreTextW = maxGenreW - padX*2;
  var genreFontSize = 23;
  ctx.font = '800 ' + genreFontSize + 'px Arial, sans-serif';
  while (ctx.measureText(genreText).width > maxGenreTextW && genreFontSize > 14){
    genreFontSize -= 1;
    ctx.font = '800 ' + genreFontSize + 'px Arial, sans-serif';
  }

  var genreDisplayText = genreText;
  if (ctx.measureText(genreDisplayText).width > maxGenreTextW){
    while (genreDisplayText.length > 1 && ctx.measureText(genreDisplayText + '...').width > maxGenreTextW){
      genreDisplayText = genreDisplayText.slice(0, -1);
    }
    genreDisplayText = genreDisplayText.trim().replace(/[,;:\-]+$/, '') + '...';
  }

  var textW = ctx.measureText(genreDisplayText).width;
  var pillW = Math.min(textW + padX*2, maxGenreW);
  movieTplRoundRect(ctx, leftX, metaY, pillW, pillH, 16);
  ctx.fillStyle = 'rgba(163,230,53,0.11)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(163,230,53,0.72)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#c9ff66';
  ctx.textBaseline = 'middle';
  ctx.fillText(genreDisplayText, leftX+padX, metaY+pillH/2+1);
  ctx.textBaseline = 'alphabetic';

  var ratingX = leftX + pillW + metaGap;
  movieTplRoundRect(ctx, ratingX, metaY, ratingW, pillH, 16);
  ctx.fillStyle = 'rgba(7,18,29,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.stroke();
  movieTplDrawStar(ratingX+28, metaY+26, 17, '#a3e635');
  ctx.fillStyle = '#f5f7fa';
  ctx.font = '700 24px Arial, sans-serif';
  var ratingVal = parseFloat(movieTplState.rating);
  var ratingStr = (isNaN(ratingVal) ? '0.0' : ratingVal.toFixed(1)) + '/10';
  ctx.fillText(ratingStr, ratingX+54, metaY+35);

  var durationX = ratingX + ratingW + metaGap;
  movieTplRoundRect(ctx, durationX, metaY, durationW, pillH, 16);
  ctx.fillStyle = 'rgba(7,18,29,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.stroke();
  movieTplDrawClock(durationX+28, metaY+26, 16, '#22d3ee');
  ctx.fillStyle = '#f5f7fa';
  ctx.font = '700 24px Arial, sans-serif';
  var durVal = parseInt(movieTplState.duration, 10);
  var durStr = (isNaN(durVal) ? '00' : durVal) + ' min';
  ctx.fillText(durStr, durationX+54, metaY+35);

  /* Tarjeta de sinopsis tipo streaming: limpia y legible en television. */
  var cardX = leftX;
  var cardY = 462;
  var cardW = contentW;
  var cardH = 300;
  ctx.save();
  movieTplRoundRect(ctx, cardX, cardY, cardW, cardH, 26);
  ctx.fillStyle = 'rgba(5,12,21,0.69)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  var accent = ctx.createLinearGradient(cardX,0,cardX+170,0);
  accent.addColorStop(0,'#22d3ee');
  accent.addColorStop(1,'#a3e635');
  ctx.fillStyle = accent;
  movieTplRoundRect(ctx, cardX+26, cardY+25, 8, 48, 4);
  ctx.fill();

  ctx.fillStyle = '#dffaff';
  ctx.font = '800 25px Arial, sans-serif';
  ctx.fillText('SINOPSIS', cardX+54, cardY+61);
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cardX+54, cardY+82);
  ctx.lineTo(cardX+cardW-30, cardY+82);
  ctx.stroke();

  ctx.fillStyle = '#eef3f8';
  ctx.font = '500 27px Arial, sans-serif';
  movieTplWrapText(ctx, movieTplState.synopsis || '', cardX+30, cardY+126, cardW-60, 39, 4);
  ctx.restore();
}

function movieTplDrawStar(cx, cy, r, color){
  var ctx = movieTplCtx;
  ctx.save(); ctx.fillStyle = color; ctx.beginPath();
  for(var i=0; i<5; i++){
    var outerAngle = -Math.PI/2 + i*(2*Math.PI/5);
    var innerAngle = outerAngle + Math.PI/5;
    var ox = cx + r*Math.cos(outerAngle), oy = cy + r*Math.sin(outerAngle);
    var ix = cx + (r*.45)*Math.cos(innerAngle), iy = cy + (r*.45)*Math.sin(innerAngle);
    if(i===0) ctx.moveTo(ox,oy); else ctx.lineTo(ox,oy);
    ctx.lineTo(ix,iy);
  }
  ctx.closePath(); ctx.fill(); ctx.restore();
}

function movieTplDrawClock(cx, cy, r, color){
  var ctx = movieTplCtx;
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx,cy); ctx.lineTo(cx,cy-r*.55); ctx.moveTo(cx,cy); ctx.lineTo(cx+r*.4,cy+r*.2); ctx.stroke();
  ctx.restore();
}

async function movieTplSearchMovies(query){
  if(!MOVIE_TPL_TMDB_KEY) throw new Error('Falta la clave TMDB en config.js');
  var url = 'https://api.themoviedb.org/3/search/movie?api_key=' + MOVIE_TPL_TMDB_KEY + '&language=es-ES&query=' + encodeURIComponent(query);
  var res = await fetch(url);
  if(!res.ok) throw new Error('Error TMDB: ' + res.status);
  var data = await res.json();
  return data.results || [];
}

async function movieTplGetMovieDetails(id){
  var url = 'https://api.themoviedb.org/3/movie/' + id + '?api_key=' + MOVIE_TPL_TMDB_KEY + '&language=es-ES';
  var res = await fetch(url);
  if(!res.ok) throw new Error('Error TMDB detalle: ' + res.status);
  return res.json();
}

async function movieTplGetMovieImages(id){
  var url = 'https://api.themoviedb.org/3/movie/' + id + '/images?api_key=' + MOVIE_TPL_TMDB_KEY + '&include_image_language=es,en,null';
  var res = await fetch(url);
  if(!res.ok) throw new Error('Error TMDB imagenes: ' + res.status);
  var data = await res.json();
  return data.posters || [];
}

function movieTplRenderResults(results){
  var box = document.getElementById('tplSearchResults');
  if(!box) return;
  box.innerHTML = '';
  if(!results.length){
    box.innerHTML = '<p style="color:var(--muted);font-size:.8rem;">Sin resultados.</p>';
    return;
  }
  results.slice(0,8).forEach(function(movie){
    var item = document.createElement('div');
    item.className = 'movieTplResultItem';
    var posterSrc = movie.poster_path ? 'https://image.tmdb.org/t/p/w92' + movie.poster_path : '';
    var year = movie.release_date ? movie.release_date.slice(0,4) : '-';
    item.innerHTML = '<img src="' + movieTplEsc(posterSrc) + '" alt=""><div class="meta"><div class="t">' + movieTplEsc(movie.title) + '</div><div class="y">' + movieTplEsc(year) + '</div></div>';
    item.addEventListener('click', function(){ movieTplSelectMovie(movie.id); });
    box.appendChild(item);
  });
}

async function movieTplDoSearch(){
  var q = (document.getElementById('tplSearchInput') || {}).value || '';
  q = q.trim();
  if(!q) return;
  movieTplSetStatus('Buscando...', '');
  try{
    var results = await movieTplSearchMovies(q);
    movieTplRenderResults(results);
    movieTplSetStatus('', '');
  }catch(err){
    console.error(err);
    movieTplSetStatus('Error al buscar: ' + err.message, 'err');
  }
}

async function movieTplSelectMovie(id){
  movieTplSetStatus('Cargando datos de la pelicula...', '');
  try{
    var details = await movieTplGetMovieDetails(id);
    var year = details.release_date ? details.release_date.slice(0,4) : '';
    document.getElementById('tplTitle').value = details.title ? (details.title + (year ? ' (' + year + ')' : '')) : '';
    document.getElementById('tplGenre').value = (details.genres || []).map(function(g){ return g.name; }).join(', ');
    document.getElementById('tplRating').value = details.vote_average ? details.vote_average.toFixed(1) : '0.0';
    document.getElementById('tplDuration').value = details.runtime || 0;
    document.getElementById('tplSynopsis').value = details.overview || '';
    var posterUrl = details.poster_path ? 'https://image.tmdb.org/t/p/w780' + details.poster_path : '';
    document.getElementById('tplPosterUrl').value = posterUrl;
    await movieTplSyncStateFromInputs();
    movieTplSetStatus('Datos cargados', 'ok');
    try{
      var posters = await movieTplGetMovieImages(id);
      movieTplRenderPosterGallery(posters, posterUrl);
    }catch(e){ console.warn('No se pudieron cargar posters alternativos', e); }
  }catch(err){
    console.error(err);
    movieTplSetStatus('Error al cargar la pelicula: ' + err.message, 'err');
  }
}

function movieTplRenderPosterGallery(posters, currentUrl){
  var gallery = document.getElementById('tplPosterGallery');
  var label = document.getElementById('tplPosterGalleryLabel');
  if(!gallery || !label) return;
  gallery.innerHTML = '';
  if(!posters || !posters.length){ label.style.display = 'none'; return; }
  label.style.display = 'block';
  label.textContent = 'Elegir otro poster (' + posters.length + ' disponibles)';
  posters.forEach(function(poster){
    var fullUrl = 'https://image.tmdb.org/t/p/w780' + poster.file_path;
    var thumbUrl = 'https://image.tmdb.org/t/p/w154' + poster.file_path;
    var thumb = document.createElement('div');
    thumb.className = 'movieTplPosterThumb';
    if(fullUrl === currentUrl) thumb.classList.add('selected');
    var img = document.createElement('img');
    img.src = thumbUrl;
    img.alt = '';
    thumb.appendChild(img);
    thumb.addEventListener('click', async function(){
      document.querySelectorAll('.movieTplPosterThumb').forEach(function(el){ el.classList.remove('selected'); });
      thumb.classList.add('selected');
      document.getElementById('tplPosterUrl').value = fullUrl;
      await movieTplSyncStateFromInputs();
    });
    gallery.appendChild(thumb);
  });
}

function movieTplSyncStateFromInputsDebounced(){
  clearTimeout(movieTplDebounceTimer);
  movieTplDebounceTimer = setTimeout(movieTplSyncStateFromInputs, 250);
}

async function movieTplSyncStateFromInputs(){
  movieTplState.title = document.getElementById('tplTitle').value;
  movieTplState.genre = document.getElementById('tplGenre').value;
  movieTplState.rating = document.getElementById('tplRating').value;
  movieTplState.duration = document.getElementById('tplDuration').value;
  movieTplState.synopsis = document.getElementById('tplSynopsis').value;
  var newPosterUrl = document.getElementById('tplPosterUrl').value.trim();
  if(newPosterUrl !== movieTplState.posterUrl){
    movieTplState.posterUrl = newPosterUrl;
    if(newPosterUrl){
      try{ movieTplPosterImg = await movieTplLoadImage(newPosterUrl, true); }
      catch(e){
        try{ movieTplPosterImg = await movieTplLoadImage(newPosterUrl, false); }
        catch(e2){ movieTplPosterImg = null; console.warn('No se pudo cargar el poster', e2); }
      }
    } else {
      movieTplPosterImg = null;
    }
    movieTplResetPosterAdjust();
  }
  movieTplDraw();
}

function movieTplResetPosterAdjust(){
  movieTplState.posterZoom = 100;
  movieTplState.posterOffsetX = 0;
  movieTplState.posterOffsetY = 0;
  var zoom = document.getElementById('tplPosterZoom');
  var offX = document.getElementById('tplPosterOffsetX');
  var offY = document.getElementById('tplPosterOffsetY');
  var val = document.getElementById('tplPosterZoomVal');
  if(zoom) zoom.value = 100;
  if(offX) offX.value = 0;
  if(offY) offY.value = 0;
  if(val) val.textContent = '100';
}

function movieTplSetStatus(msg, cls){
  var el = document.getElementById('tplStatus');
  if(!el) return;
  el.textContent = msg || '';
  el.className = 'movieTplStatus' + (cls ? ' ' + cls : '');
}

function movieTplCanvasToPngBlob(){
  return new Promise(function(resolve, reject){
    try{
      movieTplCanvas.toBlob(function(blob){
        if(blob) resolve(blob);
        else reject(new Error('No se pudo generar el PNG'));
      }, 'image/png');
    }catch(err){ reject(err); }
  });
}

async function movieTplDownloadPng(){
  try{
    movieTplDraw();
    var blob = await movieTplCanvasToPngBlob();
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    var safeTitle = (movieTplState.title || 'plantilla').toLowerCase().replace(/[^a-z0-9]+/gi,'_').slice(0,40);
    a.href = url;
    a.download = 'm17liv3_' + (safeTitle || 'plantilla') + '.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function(){ URL.revokeObjectURL(url); }, 1000);
    movieTplSetStatus('PNG transparente descargado', 'ok');
  }catch(err){
    movieTplSetStatus('Error al descargar: posible problema CORS con el poster.', 'err');
  }
}

async function movieTplUploadImgBB(){
  if(!MOVIE_TPL_IMGBB_KEY){ movieTplSetStatus('Falta la clave de imgBB en config.js', 'err'); return; }
  movieTplSetStatus('Generando imagen...', '');
  movieTplDraw();
  var blob;
  try{ blob = await movieTplCanvasToPngBlob(); }
  catch(err){ movieTplSetStatus('Error al generar la imagen. Puede ser CORS del poster.', 'err'); return; }
  movieTplSetStatus('Subiendo a imgBB...', '');
  try{
    var formData = new FormData();
    formData.append('image', blob);
    var res = await fetch('https://api.imgbb.com/1/upload?key=' + MOVIE_TPL_IMGBB_KEY, { method:'POST', body:formData });
    var data = await res.json();
    if(data.success){
      var link = data.data.url;
      var linkBox = document.getElementById('tplLinkBox');
      var copyBtn = document.getElementById('tplCopyBtn');
      if(linkBox){ linkBox.textContent = link; linkBox.classList.add('show'); }
      if(copyBtn){ copyBtn.disabled = false; copyBtn.dataset.link = link; }
      movieTplSetStatus('Subido correctamente', 'ok');
    } else {
      throw new Error((data.error && data.error.message) || 'Error desconocido de imgBB');
    }
  }catch(err){
    console.error(err);
    movieTplSetStatus('Error al subir a imgBB: ' + err.message, 'err');
  }
}

async function movieTplCopyLink(){
  var btn = document.getElementById('tplCopyBtn');
  var link = btn && btn.dataset.link;
  if(!link) return;
  try{
    await navigator.clipboard.writeText(link);
    movieTplSetStatus('Enlace copiado al portapapeles', 'ok');
  }catch(err){
    movieTplSetStatus('No se pudo copiar automaticamente. Copialo manualmente.', 'err');
  }
}

function movieTplRenderFixedPreviews(){
  [
    {slot:'pelicula_1', imgId:'tplFixedPreview1'},
    {slot:'pelicula_2', imgId:'tplFixedPreview2'},
    {slot:'pelicula_3', imgId:'tplFixedPreview3'}
  ].forEach(function(item){
    movieTplRefreshFixedPreview(item.slot, item.imgId);
  });
}

function movieTplRefreshFixedPreview(slotKey, imgId){
  var img = document.getElementById(imgId);
  if(!img) return;
  img.onerror = function(){ this.style.display = 'none'; };
  img.onload = function(){ this.style.display = 'block'; };
  img.src = fixedAppImageUrl(slotKey, true);
}

async function uploadBlobToFixedSlot(slotKey, blob, contentType){
  var slot = fixedSlotByKey(slotKey);
  var sb = initSupabase();
  if (!sb || !sb.storage) throw new Error('Supabase no esta disponible');
  var res = await sb.storage.from(FIXED_IMAGE_BUCKET).upload(slot.path, blob, {
    // Las tres películas usan exactamente la misma política de caché.
    // Película 3 no recibe ya ningún tratamiento especial.
    cacheControl: '1',
    upsert: true,
    contentType: contentType || 'image/jpeg'
  });
  if (res.error) throw res.error;
  return fixedAppImageBaseUrl(slotKey);
}




async function movieTplUploadToFixed(slotKey, btnEl){
  // Las plantillas de películas solo pueden escribir en sus tres rutas propias.
  // Esto evita cualquier cruce accidental con SERIE 1, 2 o 3.
  var allowedMovieSlots = { pelicula_1: true, pelicula_2: true, pelicula_3: true };
  if (!allowedMovieSlots[slotKey]) {
    movieTplSetStatus('Destino de película no válido.', 'err');
    showToast('Destino de película no válido', 'error');
    return;
  }
  var slot = fixedSlotByKey(slotKey);
  if(!slot) return;
  movieTplSetStatus('Generando imagen para ' + slot.label + '...', '');
  movieTplDraw();
  var blob;
  try { blob = await movieTplCanvasToPngBlob(); }
  catch(err){ movieTplSetStatus('Error al generar la imagen. Puede ser CORS del poster.', 'err'); return; }
  var oldText = btnEl ? btnEl.textContent : '';
  if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'Subiendo...'; }
  try {
    await uploadBlobToFixedSlot(slotKey, blob, 'image/png');
    movieTplSetStatus('Subida correctamente a ' + slot.label + (slotKey === 'pelicula_3' ? ' · enlace público actualizado sin caché' : ''), 'ok');
    movieTplRenderFixedPreviews();
    try { loadFixedSlotImage(slotKey); } catch(e) {}
    showToast(slot.label + ' sustituida correctamente');
  } catch(err){
    console.error(err);
    movieTplSetStatus('Error al subir a ' + slot.label + ': ' + (err && err.message ? err.message : 'error desconocido'), 'err');
    showToast('Error al sustituir ' + slot.label, 'error');
  }
  if (btnEl) { btnEl.disabled = false; btnEl.textContent = oldText || 'Subir'; }
}

// ========== FIN PLANTILLAS PELICULAS ADMIN ==========

// ========== PLANTILLAS SERIES ADMIN ==========
var SERIES_TPL_TMDB_KEY = CONFIG.tmdbKey || '';
var SERIES_TPL_IMGBB_KEY = CONFIG.templateImgBBKey || CONFIG.cartImgBBKey || '';
var SERIES_TPL_LOGO_STORAGE_KEY = 'm17liv3_series_template_logo_dataurl';
var seriesTplInitialized = false;
var seriesTplCanvas = null;
var seriesTplCtx = null;
var seriesTplW = 1600;
var seriesTplH = 900;
var seriesTplPosterImg = null;
var seriesTplLogoImg = null;
var seriesTplDebounceTimer = null;
var seriesTplState = {
  title: 'TITULO DE LA SERIE',
  genre: 'GENERO',
  year: '2026',
  rating: '0.0',
  seasons: '1',
  episodes: '8',
  creator: 'CREADOR/A',
  cast: 'REPARTO PRINCIPAL',
  synopsis: 'Escribe aqui la sinopsis de la serie. Tambien puedes buscar en TMDB para rellenar automaticamente titulo, genero, puntuacion, temporadas, episodios, reparto, portada y descripcion.',
  posterUrl: '',
  logoDataUrl: null,
  posterZoom: 100,
  posterOffsetX: 0,
  posterOffsetY: 0
};

function openSeriesTemplates() {
  closeSheet('menuSheet','menuOverlay');
  seriesTplInit();
  openSheet('seriesTplSheet','seriesTplOverlay');
  setTimeout(function(){ seriesTplDraw(); seriesTplRenderFixedPreviews(); }, 80);
}

function seriesTplInit() {
  if (seriesTplInitialized) return;
  seriesTplCanvas = document.getElementById('seriesTplCanvas');
  if (!seriesTplCanvas) return;
  seriesTplCtx = seriesTplCanvas.getContext('2d');
  seriesTplW = seriesTplCanvas.width;
  seriesTplH = seriesTplCanvas.height;

  var searchBtn = document.getElementById('seriesTplSearchBtn');
  var searchInput = document.getElementById('seriesTplSearchInput');
  if (searchBtn) searchBtn.addEventListener('click', seriesTplDoSearch);
  if (searchInput) searchInput.addEventListener('keydown', function(e){ if(e.key === 'Enter') seriesTplDoSearch(); });

  ['seriesTplTitle','seriesTplGenre','seriesTplYear','seriesTplRating','seriesTplSeasons','seriesTplEpisodes','seriesTplCreator','seriesTplCast','seriesTplSynopsis','seriesTplPosterUrl'].forEach(function(id){
    var el = document.getElementById(id);
    if (el) el.addEventListener('input', seriesTplSyncStateFromInputsDebounced);
  });

  var zoom = document.getElementById('seriesTplPosterZoom');
  var offX = document.getElementById('seriesTplPosterOffsetX');
  var offY = document.getElementById('seriesTplPosterOffsetY');
  var reset = document.getElementById('seriesTplPosterResetBtn');
  if (zoom) zoom.addEventListener('input', function(){
    seriesTplState.posterZoom = parseFloat(zoom.value);
    document.getElementById('seriesTplPosterZoomVal').textContent = zoom.value;
    seriesTplDraw();
  });
  if (offX) offX.addEventListener('input', function(){ seriesTplState.posterOffsetX = parseFloat(offX.value); seriesTplDraw(); });
  if (offY) offY.addEventListener('input', function(){ seriesTplState.posterOffsetY = parseFloat(offY.value); seriesTplDraw(); });
  if (reset) reset.addEventListener('click', function(){ seriesTplResetPosterAdjust(); seriesTplDraw(); });

  var downloadBtn = document.getElementById('seriesTplDownloadBtn');
  var uploadBtn1 = document.getElementById('seriesTplUploadFixed1Btn');
  var uploadBtn2 = document.getElementById('seriesTplUploadFixed2Btn');
  var uploadBtn3 = document.getElementById('seriesTplUploadFixed3Btn');
  if (downloadBtn) downloadBtn.onclick = seriesTplDownloadPng;
  if (uploadBtn1) uploadBtn1.onclick = function(){ seriesTplUploadToFixed('serie_1', this); };
  if (uploadBtn2) uploadBtn2.onclick = function(){ seriesTplUploadToFixed('serie_2', this); };
  if (uploadBtn3) uploadBtn3.onclick = function(){ seriesTplUploadToFixed('serie_3', this); };

  seriesTplFillInputsFromState();
  seriesTplDraw();
  seriesTplInitialized = true;
}

document.addEventListener('DOMContentLoaded', seriesTplInit);

function seriesTplFillInputsFromState() {
  var map = {
    seriesTplTitle: 'title',
    seriesTplGenre: 'genre',
    seriesTplYear: 'year',
    seriesTplRating: 'rating',
    seriesTplSeasons: 'seasons',
    seriesTplEpisodes: 'episodes',
    seriesTplCreator: 'creator',
    seriesTplCast: 'cast',
    seriesTplSynopsis: 'synopsis',
    seriesTplPosterUrl: 'posterUrl'
  };
  Object.keys(map).forEach(function(id){
    var el = document.getElementById(id);
    if (el) el.value = seriesTplState[map[id]] || '';
  });
}

function seriesTplResetAll() {
  seriesTplState.title = 'TITULO DE LA SERIE';
  seriesTplState.genre = 'GENERO';
  seriesTplState.year = '2026';
  seriesTplState.rating = '0.0';
  seriesTplState.seasons = '1';
  seriesTplState.episodes = '8';
  seriesTplState.creator = 'CREADOR/A';
  seriesTplState.cast = 'REPARTO PRINCIPAL';
  seriesTplState.synopsis = 'Escribe aqui la sinopsis de la serie. Tambien puedes buscar en TMDB para rellenar automaticamente titulo, genero, puntuacion, temporadas, episodios, reparto, portada y descripcion.';
  seriesTplState.posterUrl = '';
  seriesTplPosterImg = null;
  seriesTplFillInputsFromState();
  seriesTplResetPosterAdjust();
  var results = document.getElementById('seriesTplSearchResults');
  var gallery = document.getElementById('seriesTplPosterGallery');
  var label = document.getElementById('seriesTplPosterGalleryLabel');
  var linkBox = document.getElementById('seriesTplLinkBox');
  if(results) results.innerHTML = '';
  if(gallery) gallery.innerHTML = '';
  if(label) label.style.display = 'none';
  if(linkBox) { linkBox.textContent = ''; linkBox.classList.remove('show'); }
  var copyBtn = document.getElementById('seriesTplCopyBtn');
  if(copyBtn) { copyBtn.disabled = true; delete copyBtn.dataset.link; }
  seriesTplSetStatus('Plantilla limpia', 'ok');
  seriesTplDraw();
}

function seriesTplLoadImage(src, crossOrigin) {
  return new Promise(function(resolve, reject){
    var img = new Image();
    if (crossOrigin) img.crossOrigin = 'anonymous';
    img.onload = function(){ resolve(img); };
    img.onerror = function(e){ reject(e); };
    img.src = src;
  });
}

function seriesTplEsc(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function seriesTplRoundRect(ctx, x, y, w, h, r){
  ctx.beginPath();
  ctx.moveTo(x+r, y);
  ctx.arcTo(x+w, y, x+w, y+h, r);
  ctx.arcTo(x+w, y+h, x, y+h, r);
  ctx.arcTo(x, y+h, x, y, r);
  ctx.arcTo(x, y, x+w, y, r);
  ctx.closePath();
}

function seriesTplWrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines){
  var words = String(text || '').split(/\s+/).filter(Boolean);
  var line = '';
  var lines = [];
  for (var n=0; n<words.length; n++){
    var testLine = line + words[n] + ' ';
    if (ctx.measureText(testLine).width > maxWidth && n > 0){
      lines.push(line.trim());
      line = words[n] + ' ';
    } else {
      line = testLine;
    }
  }
  lines.push(line.trim());
  if (maxLines && lines.length > maxLines){
    lines = lines.slice(0, maxLines);
    var last = lines[maxLines-1];
    while (ctx.measureText(last + '...').width > maxWidth && last.length > 0){ last = last.slice(0,-1); }
    lines[maxLines-1] = last.trim() + '...';
  }
  lines.forEach(function(l, i){ ctx.fillText(l, x, y + i*lineHeight); });
  return lines.length;
}

function seriesTplDraw(){
  if(!seriesTplCtx) return;
  var ctx = seriesTplCtx, W = seriesTplW, H = seriesTplH;
  ctx.clearRect(0,0,W,H);
  seriesTplDrawDots(W-285, 48, 215, 150);
  seriesTplDrawPoster();
  seriesTplDrawTextContent();
  seriesTplDrawNeonFrame();
}

function seriesTplDrawDots(x0,y0,w,h){
  var ctx = seriesTplCtx;
  ctx.save();
  ctx.fillStyle = 'rgba(34,211,238,0.18)';
  var gap = 24;
  for(var x=x0; x<x0+w; x+=gap){
    for(var y=y0; y<y0+h; y+=gap){
      ctx.beginPath(); ctx.arc(x,y,1.6,0,Math.PI*2); ctx.fill();
    }
  }
  ctx.restore();
}

function seriesTplDrawNeonFrame(){
  var ctx = seriesTplCtx, W = seriesTplW, H = seriesTplH;
  ctx.save();
  var accent = ctx.createLinearGradient(62,0,330,0);
  accent.addColorStop(0,'#22d3ee');
  accent.addColorStop(1,'#a3e635');
  ctx.strokeStyle = accent;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(62,H-36);
  ctx.lineTo(300,H-36);
  ctx.stroke();

  var topAccent = ctx.createLinearGradient(W-470,0,W-76,0);
  topAccent.addColorStop(0,'rgba(34,211,238,0)');
  topAccent.addColorStop(1,'rgba(163,230,53,0.80)');
  ctx.strokeStyle = topAccent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W-470,91);
  ctx.lineTo(W-76,91);
  ctx.stroke();
  ctx.restore();
}

function seriesTplDrawLogo(){
  var ctx = seriesTplCtx;
  var posterX = 45, posterW = 580 * (2/3);
  var areaW = 320, areaH = 230;
  var areaX = posterX + (posterW - areaW)/2;
  var areaY = 25;
  if (seriesTplLogoImg){
    var iw = seriesTplLogoImg.width, ih = seriesTplLogoImg.height;
    var scale = Math.min(areaW/iw, areaH/ih);
    var dw = iw*scale, dh = ih*scale;
    var dx = areaX + (areaW-dw)/2;
    var dy = areaY + (areaH-dh)/2;
    ctx.drawImage(seriesTplLogoImg, dx, dy, dw, dh);
  } else {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8,8]);
    seriesTplRoundRect(ctx, areaX, areaY, areaW, areaH, 14);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.font = '600 24px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TU LOGO AQUI', areaX+areaW/2, areaY+areaH/2);
    ctx.restore();
  }
}

function seriesTplDrawPoster(){
  var ctx = seriesTplCtx;
  var h = 760, w = h * (2/3), x = 58, y = 70, r = 30;
  ctx.save();
  seriesTplRoundRect(ctx, x-4, y-4, w+8, h+8, r+4);
  var grad = ctx.createLinearGradient(x,y,x+w,y+h);
  grad.addColorStop(0,'rgba(34,211,238,0.95)');
  grad.addColorStop(0.55,'rgba(34,211,238,0.42)');
  grad.addColorStop(1,'rgba(163,230,53,0.92)');
  ctx.strokeStyle = grad;
  ctx.lineWidth = 3;
  ctx.shadowColor = 'rgba(0,0,0,0.82)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 18;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  seriesTplRoundRect(ctx, x, y, w, h, r);
  ctx.clip();
  if (seriesTplPosterImg){
    ctx.fillStyle = '#0d1422'; ctx.fillRect(x,y,w,h);
    var ir = seriesTplPosterImg.width / seriesTplPosterImg.height;
    var tr = w / h;
    var sw, sh;
    if (ir > tr){ sh = seriesTplPosterImg.height; sw = sh * tr; }
    else { sw = seriesTplPosterImg.width; sh = sw / tr; }
    var zoom = (seriesTplState.posterZoom || 100) / 100;
    sw = sw / zoom; sh = sh / zoom;
    var drawW = w, drawH = h;
    if (sw > seriesTplPosterImg.width){ var ratioW = seriesTplPosterImg.width / sw; sw = seriesTplPosterImg.width; drawW = w * ratioW; }
    if (sh > seriesTplPosterImg.height){ var ratioH = seriesTplPosterImg.height / sh; sh = seriesTplPosterImg.height; drawH = h * ratioH; }
    var maxOffX = seriesTplPosterImg.width - sw;
    var maxOffY = seriesTplPosterImg.height - sh;
    var sx = (seriesTplPosterImg.width - sw) / 2;
    var sy = (seriesTplPosterImg.height - sh) / 2;
    sx += (seriesTplState.posterOffsetX || 0) / 100 * (maxOffX / 2);
    sy += (seriesTplState.posterOffsetY || 0) / 100 * (maxOffY / 2);
    sx = Math.max(0, Math.min(maxOffX, sx));
    sy = Math.max(0, Math.min(maxOffY, sy));
    var dx = x + (w-drawW)/2;
    var dy = y + (h-drawH)/2;
    ctx.drawImage(seriesTplPosterImg, sx, sy, sw, sh, dx, dy, drawW, drawH);
  } else {
    ctx.fillStyle = 'rgba(13,20,34,0.94)'; ctx.fillRect(x,y,w,h);
    ctx.strokeStyle = '#3a4a66'; ctx.lineWidth = 4;
    var ix = x+w/2-65, iy = y+h/2-130, isz = 130;
    seriesTplRoundRect(ctx, ix, iy, isz, isz, 14); ctx.stroke();
    ctx.beginPath(); ctx.arc(ix+isz*.7, iy+isz*.3, 10, 0, Math.PI*2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ix+15, iy+isz-20); ctx.lineTo(ix+isz*.4, iy+isz*.55); ctx.lineTo(ix+isz*.6, iy+isz*.75); ctx.lineTo(ix+isz*.8, iy+isz*.45); ctx.lineTo(ix+isz-15, iy+isz-20); ctx.stroke();
    ctx.fillStyle = '#5a6a85'; ctx.font = '700 36px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('PORTADA', x+w/2, y+h/2+90); ctx.textAlign = 'left';
  }
  ctx.restore();
}

function seriesTplDrawTextContent(){
  var ctx = seriesTplCtx, W = seriesTplW;
  var leftX = 620;
  var contentW = W-leftX-76;
  ctx.textBaseline = 'alphabetic';

  ctx.save();
  seriesTplRoundRect(ctx, leftX, 63, 330, 56, 28);
  ctx.fillStyle = 'rgba(7,18,29,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(34,211,238,0.52)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.fillStyle = '#22d3ee';
  ctx.arc(leftX+28,91,6,0,Math.PI*2);
  ctx.fill();
  ctx.fillStyle = '#dffaff';
  ctx.font = '800 22px Arial, sans-serif';
  ctx.fillText('SERIE RECOMENDADA', leftX+48,99);
  ctx.restore();

  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.70)';
  ctx.shadowBlur = 14;
  ctx.font = '900 67px Arial, sans-serif';
  var titleText = (seriesTplState.title || 'TITULO DE LA SERIE').toUpperCase();
  seriesTplWrapText(ctx, titleText, leftX, 210, contentW, 72, 2);
  ctx.shadowBlur = 0;

  var metaY = 320;
  var genreText = (seriesTplState.genre || 'GENERO').toUpperCase();
  var genreFontSize = 22;
  ctx.font = '800 ' + genreFontSize + 'px Arial, sans-serif';
  while(ctx.measureText(genreText).width > 320 && genreFontSize > 17){
    genreFontSize -= 1;
    ctx.font = '800 ' + genreFontSize + 'px Arial, sans-serif';
  }
  var padX = 22, pillH = 52;
  var pillW = Math.min(ctx.measureText(genreText).width + padX*2, 364);
  seriesTplRoundRect(ctx, leftX, metaY, pillW, pillH, 16);
  ctx.fillStyle = 'rgba(163,230,53,0.11)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(163,230,53,0.72)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#c9ff66';
  ctx.textBaseline = 'middle';
  ctx.fillText(genreText, leftX+padX, metaY+pillH/2+1);
  ctx.textBaseline = 'alphabetic';

  var ratingX = leftX + pillW + 16;
  var ratingW = 166;
  seriesTplRoundRect(ctx, ratingX, metaY, ratingW, pillH, 16);
  ctx.fillStyle = 'rgba(7,18,29,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.stroke();
  seriesTplDrawStar(ratingX+27, metaY+26, 17, '#a3e635');
  ctx.fillStyle = '#f5f7fa';
  ctx.font = '700 23px Arial, sans-serif';
  var ratingVal = parseFloat(seriesTplState.rating);
  var ratingStr = (isNaN(ratingVal) ? '0.0' : ratingVal.toFixed(1)) + '/10';
  ctx.fillText(ratingStr, ratingX+52, metaY+35);

  var yearX = ratingX + ratingW + 16;
  var yearW = 220;
  seriesTplRoundRect(ctx, yearX, metaY, yearW, pillH, 16);
  ctx.fillStyle = 'rgba(7,18,29,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.stroke();
  ctx.fillStyle = '#22d3ee';
  ctx.font = '800 18px Arial, sans-serif';
  ctx.fillText('ESTRENO', yearX+18, metaY+34);
  ctx.fillStyle = '#f5f7fa';
  ctx.font = '700 23px Arial, sans-serif';
  var yearText = (seriesTplState.year || '----');
  ctx.fillText(yearText, yearX+140, metaY+35);

  var secondY = 389;
  var seasons = seriesTplState.seasons || '1';
  var episodes = seriesTplState.episodes || '8';
  var seasonsW = 240;
  seriesTplRoundRect(ctx, leftX, secondY, seasonsW, 48, 15);
  ctx.fillStyle = 'rgba(7,18,29,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(34,211,238,0.28)';
  ctx.stroke();
  ctx.fillStyle = '#dffaff';
  ctx.font = '800 21px Arial, sans-serif';
  ctx.fillText(seasons + (String(seasons)==='1' ? ' TEMPORADA' : ' TEMPORADAS'), leftX+22, secondY+32);

  var episodesX = leftX + seasonsW + 16;
  var episodesW = 235;
  seriesTplRoundRect(ctx, episodesX, secondY, episodesW, 48, 15);
  ctx.fillStyle = 'rgba(7,18,29,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(34,211,238,0.28)';
  ctx.stroke();
  ctx.fillStyle = '#dffaff';
  ctx.fillText(episodes + (String(episodes)==='1' ? ' EPISODIO' : ' EPISODIOS'), episodesX+22, secondY+32);

  var cardX = leftX;
  var cardY = 466;
  var cardW = contentW;
  var cardH = 344;
  ctx.save();
  seriesTplRoundRect(ctx, cardX, cardY, cardW, cardH, 26);
  ctx.fillStyle = 'rgba(5,12,21,0.69)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#22d3ee';
  ctx.font = '800 20px Arial, sans-serif';
  ctx.fillText('CREADA POR', cardX+28, cardY+48);
  ctx.fillStyle = '#eef3f8';
  ctx.font = '600 22px Arial, sans-serif';
  seriesTplWrapText(ctx, seriesTplState.creator || '-', cardX+185, cardY+48, cardW-215, 28, 1);

  ctx.fillStyle = '#22d3ee';
  ctx.font = '800 20px Arial, sans-serif';
  ctx.fillText('REPARTO', cardX+28, cardY+91);
  ctx.fillStyle = '#eef3f8';
  ctx.font = '500 21px Arial, sans-serif';
  seriesTplWrapText(ctx, seriesTplState.cast || '-', cardX+148, cardY+91, cardW-178, 27, 2);

  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cardX+28, cardY+139);
  ctx.lineTo(cardX+cardW-28, cardY+139);
  ctx.stroke();

  var synopsisAccent = ctx.createLinearGradient(cardX,0,cardX+170,0);
  synopsisAccent.addColorStop(0,'#22d3ee');
  synopsisAccent.addColorStop(1,'#a3e635');
  ctx.fillStyle = synopsisAccent;
  seriesTplRoundRect(ctx, cardX+26, cardY+161, 8, 43, 4);
  ctx.fill();
  ctx.fillStyle = '#dffaff';
  ctx.font = '800 24px Arial, sans-serif';
  ctx.fillText('SINOPSIS', cardX+54, cardY+193);
  ctx.fillStyle = '#eef3f8';
  ctx.font = '500 24px Arial, sans-serif';
  seriesTplWrapText(ctx, seriesTplState.synopsis || '', cardX+30, cardY+237, cardW-60, 34, 4);
  ctx.restore();
}

function seriesTplDrawStar(cx, cy, r, color){
  var ctx = seriesTplCtx;
  ctx.save(); ctx.fillStyle = color; ctx.beginPath();
  for(var i=0; i<5; i++){
    var outerAngle = -Math.PI/2 + i*(2*Math.PI/5);
    var innerAngle = outerAngle + Math.PI/5;
    var ox = cx + r*Math.cos(outerAngle), oy = cy + r*Math.sin(outerAngle);
    var ix = cx + (r*.45)*Math.cos(innerAngle), iy = cy + (r*.45)*Math.sin(innerAngle);
    if(i===0) ctx.moveTo(ox,oy); else ctx.lineTo(ox,oy);
    ctx.lineTo(ix,iy);
  }
  ctx.closePath(); ctx.fill(); ctx.restore();
}

async function seriesTplSearchShows(query){
  if(!SERIES_TPL_TMDB_KEY) throw new Error('Falta la clave TMDB en config.js');
  var url = 'https://api.themoviedb.org/3/search/tv?api_key=' + SERIES_TPL_TMDB_KEY + '&language=es-ES&query=' + encodeURIComponent(query);
  var res = await fetch(url);
  if(!res.ok) throw new Error('Error TMDB: ' + res.status);
  var data = await res.json();
  return data.results || [];
}

async function seriesTplGetShowDetails(id){
  var url = 'https://api.themoviedb.org/3/tv/' + id + '?api_key=' + SERIES_TPL_TMDB_KEY + '&language=es-ES&append_to_response=credits';
  var res = await fetch(url);
  if(!res.ok) throw new Error('Error TMDB detalle: ' + res.status);
  return res.json();
}

async function seriesTplGetShowImages(id){
  var url = 'https://api.themoviedb.org/3/tv/' + id + '/images?api_key=' + SERIES_TPL_TMDB_KEY + '&include_image_language=es,en,null';
  var res = await fetch(url);
  if(!res.ok) throw new Error('Error TMDB imagenes: ' + res.status);
  var data = await res.json();
  return data.posters || [];
}

function seriesTplRenderResults(results){
  var box = document.getElementById('seriesTplSearchResults');
  if(!box) return;
  box.innerHTML = '';
  if(!results.length){
    box.innerHTML = '<p style="color:var(--muted);font-size:.8rem;">Sin resultados.</p>';
    return;
  }
  results.slice(0,8).forEach(function(show){
    var item = document.createElement('div');
    item.className = 'movieTplResultItem';
    var posterSrc = show.poster_path ? 'https://image.tmdb.org/t/p/w92' + show.poster_path : '';
    var year = show.first_air_date ? show.first_air_date.slice(0,4) : '-';
    item.innerHTML = '<img src="' + seriesTplEsc(posterSrc) + '" alt=""><div class="meta"><div class="t">' + seriesTplEsc(show.name) + '</div><div class="y">' + seriesTplEsc(year) + '</div></div>';
    item.addEventListener('click', function(){ seriesTplSelectShow(show.id); });
    box.appendChild(item);
  });
}

async function seriesTplDoSearch(){
  var q = (document.getElementById('seriesTplSearchInput') || {}).value || '';
  q = q.trim();
  if(!q) return;
  seriesTplSetStatus('Buscando...', '');
  try{
    var results = await seriesTplSearchShows(q);
    seriesTplRenderResults(results);
    seriesTplSetStatus('', '');
  }catch(err){
    console.error(err);
    seriesTplSetStatus('Error al buscar: ' + err.message, 'err');
  }
}

async function seriesTplSelectShow(id){
  seriesTplSetStatus('Cargando datos de la serie...', '');
  try{
    var details = await seriesTplGetShowDetails(id);
    var year = details.first_air_date ? details.first_air_date.slice(0,4) : '';
    document.getElementById('seriesTplTitle').value = details.name ? (details.name + (year ? ' (' + year + ')' : '')) : '';
    document.getElementById('seriesTplGenre').value = (details.genres || []).map(function(g){ return g.name; }).join(', ');
    document.getElementById('seriesTplYear').value = year || '';
    document.getElementById('seriesTplRating').value = details.vote_average ? details.vote_average.toFixed(1) : '0.0';
    document.getElementById('seriesTplSeasons').value = details.number_of_seasons || 0;
    document.getElementById('seriesTplEpisodes').value = details.number_of_episodes || 0;
    document.getElementById('seriesTplCreator').value = (details.created_by || []).map(function(c){ return c.name; }).join(', ') || '-';
    var cast = details.credits && details.credits.cast ? details.credits.cast.slice(0,5).map(function(c){ return c.name; }).join(', ') : '';
    document.getElementById('seriesTplCast').value = cast || '-';
    document.getElementById('seriesTplSynopsis').value = details.overview || '';
    var posterUrl = details.poster_path ? 'https://image.tmdb.org/t/p/w780' + details.poster_path : '';
    document.getElementById('seriesTplPosterUrl').value = posterUrl;
    await seriesTplSyncStateFromInputs();
    seriesTplSetStatus('Datos cargados', 'ok');
    try{
      var posters = await seriesTplGetShowImages(id);
      seriesTplRenderPosterGallery(posters, posterUrl);
    }catch(e){ console.warn('No se pudieron cargar posters alternativos', e); }
  }catch(err){
    console.error(err);
    seriesTplSetStatus('Error al cargar la serie: ' + err.message, 'err');
  }
}

function seriesTplRenderPosterGallery(posters, currentUrl){
  var gallery = document.getElementById('seriesTplPosterGallery');
  var label = document.getElementById('seriesTplPosterGalleryLabel');
  if(!gallery || !label) return;
  gallery.innerHTML = '';
  if(!posters || !posters.length){ label.style.display = 'none'; return; }
  label.style.display = 'block';
  label.textContent = 'Elegir otro poster (' + posters.length + ' disponibles)';
  posters.forEach(function(poster){
    var fullUrl = 'https://image.tmdb.org/t/p/w780' + poster.file_path;
    var thumbUrl = 'https://image.tmdb.org/t/p/w154' + poster.file_path;
    var thumb = document.createElement('div');
    thumb.className = 'movieTplPosterThumb seriesTplPosterThumb';
    if(fullUrl === currentUrl) thumb.classList.add('selected');
    var img = document.createElement('img');
    img.src = thumbUrl;
    img.alt = '';
    thumb.appendChild(img);
    thumb.addEventListener('click', async function(){
      document.querySelectorAll('.seriesTplPosterThumb').forEach(function(el){ el.classList.remove('selected'); });
      thumb.classList.add('selected');
      document.getElementById('seriesTplPosterUrl').value = fullUrl;
      await seriesTplSyncStateFromInputs();
    });
    gallery.appendChild(thumb);
  });
}

function seriesTplSyncStateFromInputsDebounced(){
  clearTimeout(seriesTplDebounceTimer);
  seriesTplDebounceTimer = setTimeout(seriesTplSyncStateFromInputs, 250);
}

async function seriesTplSyncStateFromInputs(){
  seriesTplState.title = document.getElementById('seriesTplTitle').value;
  seriesTplState.genre = document.getElementById('seriesTplGenre').value;
  seriesTplState.year = document.getElementById('seriesTplYear').value;
  seriesTplState.rating = document.getElementById('seriesTplRating').value;
  seriesTplState.seasons = document.getElementById('seriesTplSeasons').value;
  seriesTplState.episodes = document.getElementById('seriesTplEpisodes').value;
  seriesTplState.creator = document.getElementById('seriesTplCreator').value;
  seriesTplState.cast = document.getElementById('seriesTplCast').value;
  seriesTplState.synopsis = document.getElementById('seriesTplSynopsis').value;
  var newPosterUrl = document.getElementById('seriesTplPosterUrl').value.trim();
  if(newPosterUrl !== seriesTplState.posterUrl){
    seriesTplState.posterUrl = newPosterUrl;
    if(newPosterUrl){
      try{ seriesTplPosterImg = await seriesTplLoadImage(newPosterUrl, true); }
      catch(e){
        try{ seriesTplPosterImg = await seriesTplLoadImage(newPosterUrl, false); }
        catch(e2){ seriesTplPosterImg = null; console.warn('No se pudo cargar el poster', e2); }
      }
    } else {
      seriesTplPosterImg = null;
    }
    seriesTplResetPosterAdjust();
  }
  seriesTplDraw();
}

function seriesTplResetPosterAdjust(){
  seriesTplState.posterZoom = 100;
  seriesTplState.posterOffsetX = 0;
  seriesTplState.posterOffsetY = 0;
  var zoom = document.getElementById('seriesTplPosterZoom');
  var offX = document.getElementById('seriesTplPosterOffsetX');
  var offY = document.getElementById('seriesTplPosterOffsetY');
  var val = document.getElementById('seriesTplPosterZoomVal');
  if(zoom) zoom.value = 100;
  if(offX) offX.value = 0;
  if(offY) offY.value = 0;
  if(val) val.textContent = '100';
}

function seriesTplHandleLogoUpload(e){
  var file = e.target.files[0];
  if(!file) return;
  var reader = new FileReader();
  reader.onload = async function(ev){
    seriesTplState.logoDataUrl = ev.target.result;
    try{ localStorage.setItem(SERIES_TPL_LOGO_STORAGE_KEY, seriesTplState.logoDataUrl); }catch(err){}
    seriesTplLogoImg = await seriesTplLoadImage(seriesTplState.logoDataUrl, false);
    var prev = document.getElementById('seriesTplLogoPreviewSmall');
    if(prev) prev.src = seriesTplState.logoDataUrl;
    seriesTplDraw();
    seriesTplSetStatus('Logo actualizado', 'ok');
  };
  reader.readAsDataURL(file);
}

async function seriesTplRestoreLogo(){
  try{
    var saved = localStorage.getItem(SERIES_TPL_LOGO_STORAGE_KEY);
    if(saved){
      seriesTplState.logoDataUrl = saved;
      seriesTplLogoImg = await seriesTplLoadImage(saved, false);
      var prev = document.getElementById('seriesTplLogoPreviewSmall');
      if(prev) prev.src = saved;
    } else {
      seriesTplLogoImg = await seriesTplLoadImage('assets/logo.png', false);
    }
    seriesTplDraw();
  }catch(err){
    console.warn(err);
    seriesTplDraw();
  }
}

function seriesTplSetStatus(msg, cls){
  var el = document.getElementById('seriesTplStatus');
  if(!el) return;
  el.textContent = msg || '';
  el.className = 'movieTplStatus' + (cls ? ' ' + cls : '');
}

function seriesTplCanvasToPngBlob(){
  return new Promise(function(resolve, reject){
    try{
      seriesTplCanvas.toBlob(function(blob){
        if(blob) resolve(blob);
        else reject(new Error('No se pudo generar el PNG'));
      }, 'image/png');
    }catch(err){ reject(err); }
  });
}

async function seriesTplDownloadPng(){
  try{
    seriesTplDraw();
    var blob = await seriesTplCanvasToPngBlob();
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    var safeTitle = (seriesTplState.title || 'serie').toLowerCase().replace(/[^a-z0-9]+/gi,'_').slice(0,40);
    a.href = url;
    a.download = 'm17liv3_serie_' + (safeTitle || 'plantilla') + '.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function(){ URL.revokeObjectURL(url); }, 1000);
    seriesTplSetStatus('PNG transparente descargado', 'ok');
  }catch(err){
    seriesTplSetStatus('Error al descargar: posible problema CORS con el poster.', 'err');
  }
}

async function seriesTplUploadImgBB(){
  if(!SERIES_TPL_IMGBB_KEY){ seriesTplSetStatus('Falta la clave de imgBB en config.js', 'err'); return; }
  seriesTplSetStatus('Generando imagen...', '');
  seriesTplDraw();
  var blob;
  try{ blob = await seriesTplCanvasToPngBlob(); }
  catch(err){ seriesTplSetStatus('Error al generar la imagen. Puede ser CORS del poster.', 'err'); return; }
  seriesTplSetStatus('Subiendo a imgBB...', '');
  try{
    var formData = new FormData();
    formData.append('image', blob);
    var res = await fetch('https://api.imgbb.com/1/upload?key=' + SERIES_TPL_IMGBB_KEY, { method:'POST', body:formData });
    var data = await res.json();
    if(data.success){
      var link = data.data.url;
      var linkBox = document.getElementById('seriesTplLinkBox');
      var copyBtn = document.getElementById('seriesTplCopyBtn');
      if(linkBox){ linkBox.textContent = link; linkBox.classList.add('show'); }
      if(copyBtn){ copyBtn.disabled = false; copyBtn.dataset.link = link; }
      seriesTplSetStatus('Subido correctamente', 'ok');
    } else {
      throw new Error((data.error && data.error.message) || 'Error desconocido de imgBB');
    }
  }catch(err){
    console.error(err);
    seriesTplSetStatus('Error al subir a imgBB: ' + err.message, 'err');
  }
}

async function seriesTplCopyLink(){
  var btn = document.getElementById('seriesTplCopyBtn');
  var link = btn && btn.dataset.link;
  if(!link) return;
  try{
    await navigator.clipboard.writeText(link);
    seriesTplSetStatus('Enlace copiado al portapapeles', 'ok');
  }catch(err){
    seriesTplSetStatus('No se pudo copiar automaticamente. Copialo manualmente.', 'err');
  }
}

function seriesTplRenderFixedPreviews(){
  [
    {slot:'serie_1', imgId:'seriesTplFixedPreview1'},
    {slot:'serie_2', imgId:'seriesTplFixedPreview2'},
    {slot:'serie_3', imgId:'seriesTplFixedPreview3'}
  ].forEach(function(item){
    seriesTplRefreshFixedPreview(item.slot, item.imgId);
  });
}

function seriesTplRefreshFixedPreview(slotKey, imgId){
  var img = document.getElementById(imgId);
  if(!img) return;
  img.onerror = function(){ this.style.display = 'none'; };
  img.onload = function(){ this.style.display = 'block'; };
  img.src = fixedAppImageUrl(slotKey, true);
}

async function seriesTplUploadToFixed(slotKey, btnEl){
  // Las plantillas de series solo pueden escribir en sus tres rutas propias.
  var allowedSeriesSlots = { serie_1: true, serie_2: true, serie_3: true };
  if (!allowedSeriesSlots[slotKey]) {
    seriesTplSetStatus('Destino de serie no válido.', 'err');
    showToast('Destino de serie no válido', 'error');
    return;
  }
  var slot = fixedSlotByKey(slotKey);
  if(!slot) return;
  seriesTplSetStatus('Generando imagen para ' + slot.label + '...', '');
  seriesTplDraw();
  var blob;
  try { blob = await seriesTplCanvasToPngBlob(); }
  catch(err){ seriesTplSetStatus('Error al generar la imagen. Puede ser CORS del poster.', 'err'); return; }
  var oldText = btnEl ? btnEl.textContent : '';
  if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'Subiendo...'; }
  try {
    await uploadBlobToFixedSlot(slotKey, blob, 'image/png');
    seriesTplSetStatus('Subida correctamente a ' + slot.label, 'ok');
    seriesTplRenderFixedPreviews();
    try { loadFixedSlotImage(slotKey); } catch(e) {}
    showToast(slot.label + ' sustituida correctamente');
  } catch(err){
    console.error(err);
    seriesTplSetStatus('Error al subir a ' + slot.label + ': ' + (err && err.message ? err.message : 'error desconocido'), 'err');
    showToast('Error al sustituir ' + slot.label, 'error');
  }
  if (btnEl) { btnEl.disabled = false; btnEl.textContent = oldText || 'Subir'; }
}

// ========== FIN PLANTILLAS SERIES ADMIN ==========


// ========== SORTEOS CLIENTES ==========
function raffleTypeLabel(type) {
  if (type === 'active') return 'Clientes activos';
  if (type === 'soon') return 'Expiran pronto (15 dias)';
  if (type === 'expired') return 'Clientes caducados';
  if (type === 'all') return 'Todos los clientes';
  return type || '-';
}

function getRaffleParticipants(type) {
  type = type || 'active';
  return clients.filter(function(c){
    var st = getStatus(c.expiry);
    if (type === 'all') return true;
    if (type === 'active') return st === 'ok' || st === 'warn';
    if (type === 'soon') return st === 'warn';
    if (type === 'expired') return st === 'exp';
    return true;
  });
}

function updateRaffleParticipantCount() {
  var sel = document.getElementById('raffleParticipantsType');
  var box = document.getElementById('raffleParticipantsCount');
  if (!box) return;
  var type = sel ? sel.value : 'active';
  var total = getRaffleParticipants(type).length;
  box.textContent = total + (total === 1 ? ' participante disponible' : ' participantes disponibles');
  box.style.color = total ? 'var(--green)' : 'var(--orange)';
}

function raffleRowToItem(row) {
  return {
    id: row.id,
    nombre: row.nombre || '',
    premio: row.premio || '',
    ganadorId: row.ganador_id || '',
    ganadorNombre: row.ganador_nombre || '',
    participantesTipo: row.participantes_tipo || '',
    participantesTotal: row.participantes_total || 0,
    createdAt: row.created_at || ''
  };
}

async function loadRaffles(showMsg) {
  try {
    if (!USE_SUPABASE) {
      try { raffles = JSON.parse(localStorage.getItem('m17_raffles') || '[]'); } catch(e) { raffles = []; }
      renderRaffleHistory();
      return raffles;
    }
    var db = initSupabase();
    var result = await db.from(SUPABASE_RAFFLES_TABLE).select('*').order('created_at', { ascending: false }).limit(30);
    if (result.error) throw result.error;
    raffles = (result.data || []).map(raffleRowToItem);
    renderRaffleHistory();
    if (showMsg && typeof showToast === 'function') showToast('Historial actualizado');
    return raffles;
  } catch(ex) {
    console.error(ex);
    if (typeof showToast === 'function') showToast('Error al cargar sorteos: ' + ex.message, 'error');
    return [];
  }
}

async function saveRaffleToStore(item) {
  if (!USE_SUPABASE) {
    item.id = genId();
    item.createdAt = new Date().toISOString();
    raffles.unshift(item);
    localStorage.setItem('m17_raffles', JSON.stringify(raffles));
    return item;
  }
  var db = initSupabase();
  var payload = {
    nombre: item.nombre || '',
    premio: item.premio || '',
    ganador_id: item.ganadorId || null,
    ganador_nombre: item.ganadorNombre || '',
    participantes_tipo: item.participantesTipo || '',
    participantes_total: item.participantesTotal || 0
  };
  var result = await db.from(SUPABASE_RAFFLES_TABLE).insert(payload).select('*').single();
  if (result.error) throw result.error;
  return raffleRowToItem(result.data);
}

function renderRaffleHistory() {
  var box = document.getElementById('raffleHistory');
  if (!box) return;
  if (!raffles.length) {
    box.innerHTML = '<div class="emptyMini">Todavia no hay sorteos guardados.</div>';
    return;
  }
  box.innerHTML = raffles.map(function(r){
    var d = '-';
    if (r.createdAt) {
      try { d = new Date(r.createdAt).toLocaleDateString('es-ES') + ' ' + new Date(r.createdAt).toLocaleTimeString('es-ES', {hour:'2-digit', minute:'2-digit'}); } catch(e) {}
    }
    return '<div class="raffleItem">' +
      '<div class="raffleItemTop">' +
        '<div class="raffleItemName">' + esc(r.nombre || 'Sorteo') + '</div>' +
        '<div class="raffleItemDate">' + esc(d) + '</div>' +
      '</div>' +
      '<div class="raffleItemMeta">Premio: <span style="color:var(--text)">' + esc(r.premio || '-') + '</span></div>' +
      '<div class="raffleItemMeta">Ganador: <span style="color:var(--green)">' + esc(r.ganadorNombre || '-') + '</span></div>' +
      '<div class="raffleItemMeta">Participantes: ' + esc(raffleTypeLabel(r.participantesTipo)) + ' · ' + esc(String(r.participantesTotal || 0)) + '</div>' +
    '</div>';
  }).join('');
}

async function openRaffles() {
  closeSheet('menuSheet','menuOverlay');
  var nameEl = document.getElementById('raffleName');
  var prizeEl = document.getElementById('rafflePrize');
  var typeEl = document.getElementById('raffleParticipantsType');
  var resultEl = document.getElementById('raffleResult');
  if (nameEl && !nameEl.value) nameEl.value = 'Sorteo mensual';
  if (prizeEl && !prizeEl.value) prizeEl.value = '1 mes gratis';
  if (typeEl && !typeEl.value) typeEl.value = 'active';
  if (resultEl) resultEl.style.display = 'none';
  lastRaffleResult = null;
  updateRaffleParticipantCount();
  openSheet('raffleSheet','raffleOverlay');
  await loadRaffles(false);
  updateRaffleParticipantCount();
}

async function runRaffle() {
  var btn = document.getElementById('raffleRunBtn');
  var nameEl = document.getElementById('raffleName');
  var prizeEl = document.getElementById('rafflePrize');
  var typeEl = document.getElementById('raffleParticipantsType');
  var nombre = (nameEl && nameEl.value ? nameEl.value : '').trim() || 'Sorteo';
  var premio = (prizeEl && prizeEl.value ? prizeEl.value : '').trim();
  var type = typeEl ? typeEl.value : 'active';

  if (!premio) {
    if (typeof showToast === 'function') showToast('Escribe el premio del sorteo', 'error');
    if (prizeEl) prizeEl.focus();
    return;
  }

  var participantes = getRaffleParticipants(type);
  if (!participantes.length) {
    if (typeof showToast === 'function') showToast('No hay participantes para este filtro', 'error');
    return;
  }

  var ok = confirm('Se elegira 1 ganador entre ' + participantes.length + ' participantes. ¿Realizar sorteo ahora?');
  if (!ok) return;

  try {
    if (btn) { btn.disabled = true; btn.textContent = 'Realizando sorteo...'; }
    var winner = participantes[Math.floor(Math.random() * participantes.length)];
    var item = {
      nombre: nombre,
      premio: premio,
      ganadorId: winner.id,
      ganadorNombre: winner.name,
      participantesTipo: type,
      participantesTotal: participantes.length
    };
    var saved = await saveRaffleToStore(item);
    lastRaffleResult = saved;
    if (!raffles.find(function(r){ return r.id === saved.id; })) raffles.unshift(saved);
    renderRaffleResult(saved);
    renderRaffleHistory();
    if (typeof showToast === 'function') showToast('Sorteo realizado: ' + saved.ganadorNombre);
  } catch(ex) {
    console.error(ex);
    if (typeof showToast === 'function') showToast('Error al guardar sorteo: ' + ex.message, 'error');
    else alert('Error al guardar sorteo: ' + ex.message);
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '&#127922; Realizar sorteo'; }
  }
}

function renderRaffleResult(r) {
  var box = document.getElementById('raffleResult');
  var name = document.getElementById('raffleWinnerName');
  var prize = document.getElementById('rafflePrizeText');
  if (!box) return;
  if (name) name.textContent = r.ganadorNombre || '-';
  if (prize) prize.textContent = 'Premio: ' + (r.premio || '-') + ' · Participantes: ' + (r.participantesTotal || 0);
  box.style.display = 'block';
}

function buildRaffleWinnerMessage(r) {
  if (!r) return '';
  return '🎉 ¡Enhorabuena!\n\n' +
    'Has sido seleccionado/a en nuestro sorteo interno.\n\n' +
    'Premio: ' + (r.premio || '-') + '\n\n' +
    'Nos pondremos en contacto contigo para aplicarlo.';
}

function buildRafflePublicMessage(r) {
  if (!r) return '';
  return '🎁 Resultado del sorteo\n\n' +
    'Sorteo: ' + (r.nombre || 'Sorteo') + '\n' +
    'Premio: ' + (r.premio || '-') + '\n' +
    'Ganador/a: ' + (r.ganadorNombre || '-') + '\n' +
    'Participantes: ' + (r.participantesTotal || 0) + '\n\n' +
    'Gracias a todos por participar.';
}

function copyRaffleWinnerMessage(btn) {
  if (!lastRaffleResult) {
    if (typeof showToast === 'function') showToast('Primero realiza un sorteo', 'error');
    return;
  }
  copyMessageText(buildRaffleWinnerMessage(lastRaffleResult), btn);
}

function copyRafflePublicMessage(btn) {
  if (!lastRaffleResult) {
    if (typeof showToast === 'function') showToast('Primero realiza un sorteo', 'error');
    return;
  }
  copyMessageText(buildRafflePublicMessage(lastRaffleResult), btn);
}
// ========== FIN SORTEOS CLIENTES ==========

// ========== MODO APP INSTALABLE PWA ==========
var deferredPWAInstallPrompt = null;

function isPWAStandalone(){
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function updatePWAInstallMenu(){
  var item = document.getElementById('pwaInstallMenuItem');
  if(!item) return;
  if(isPWAStandalone()){
    item.style.display = 'none';
  } else {
    item.style.display = 'flex';
  }
}

window.addEventListener('beforeinstallprompt', function(e){
  e.preventDefault();
  deferredPWAInstallPrompt = e;
  updatePWAInstallMenu();
});

window.addEventListener('appinstalled', function(){
  deferredPWAInstallPrompt = null;
  updatePWAInstallMenu();
});

async function installPWA(){
  if(isPWAStandalone()){
    alert('La app ya esta instalada en este dispositivo.');
    return;
  }

  if(deferredPWAInstallPrompt){
    deferredPWAInstallPrompt.prompt();
    try{
      await deferredPWAInstallPrompt.userChoice;
    }catch(err){}
    deferredPWAInstallPrompt = null;
    updatePWAInstallMenu();
    return;
  }

  var ua = navigator.userAgent || '';
  var isIOS = /iphone|ipad|ipod/i.test(ua);
  if(isIOS){
    alert('Para instalarla en iPhone/iPad: abre esta web en Safari, toca Compartir y elige "Anadir a pantalla de inicio".');
  } else {
    alert('Para instalarla: abre el menu del navegador y pulsa "Instalar app" o "Anadir a pantalla de inicio". En Chrome Android tambien puede aparecer el aviso automaticamente.');
  }
}

if('serviceWorker' in navigator){
  window.addEventListener('load', function(){
    navigator.serviceWorker.register('./sw.js').catch(function(err){
      console.warn('No se pudo registrar el Service Worker PWA:', err);
    });
    updatePWAInstallMenu();
  });
} else {
  window.addEventListener('load', updatePWAInstallMenu);
}
// ========== FIN MODO APP INSTALABLE PWA ==========



// Refuerzo visual: añade el botón Borrar al historial aunque la PWA conserve parte del listado en caché.
document.addEventListener('DOMContentLoaded', function(){
  setTimeout(ensurePaymentDeleteButtons, 500);
  setTimeout(ensurePaymentDeleteButtons, 1500);
});
setInterval(function(){
  var paymentsSheet = document.getElementById('paymentsSheet');
  if (paymentsSheet && paymentsSheet.classList.contains('open')) ensurePaymentDeleteButtons();
}, 1200);

document.addEventListener('DOMContentLoaded', function(){
  setTimeout(ensureMessageTemplateEditorUi, 700);
});

document.addEventListener('DOMContentLoaded', function(){
  setTimeout(cleanupDuplicateMessageTemplateButtons, 900);
});


function finalEnhancementsBoot() {
  try { renderTagFilterBar(); } catch(e) {}
}
document.addEventListener('DOMContentLoaded', function(){
  setTimeout(finalEnhancementsBoot, 800);

});





// ========== PROTECCION DE SELECCION EN CARTELERA ADMIN ==========
function clearCarteleraProtectedSelection() {
  try {
    var selection = window.getSelection ? window.getSelection() : null;
    if (selection && selection.rangeCount) selection.removeAllRanges();
  } catch (e) {}
}

function installCarteleraProtectedSelectionGuard() {
  var sheet = document.getElementById('carteleraSheet');
  if (!sheet || sheet.dataset.selectionGuard === '1') return;
  sheet.dataset.selectionGuard = '1';

  var protectedSelector = '.cartProtectedDisplay, #cart-prev-evento, #cart-prev-text, #cart-preview-img';
  ['selectstart', 'dragstart', 'contextmenu'].forEach(function(type) {
    sheet.addEventListener(type, function(event) {
      if (event.target && event.target.closest && event.target.closest(protectedSelector)) {
        event.preventDefault();
        clearCarteleraProtectedSelection();
      }
    }, true);
  });

  sheet.addEventListener('mousedown', function(event) {
    if (event.target && event.target.closest && event.target.closest(protectedSelector)) {
      clearCarteleraProtectedSelection();
      if (event.detail > 1) event.preventDefault();
    }
  }, true);

  document.addEventListener('selectionchange', function() {
    var selection = window.getSelection ? window.getSelection() : null;
    if (!selection || !selection.rangeCount || !selection.anchorNode) return;
    var node = selection.anchorNode.nodeType === 1 ? selection.anchorNode : selection.anchorNode.parentElement;
    if (node && node.closest && node.closest('#carteleraSheet') && node.closest(protectedSelector)) {
      selection.removeAllRanges();
    }
  });
}

document.addEventListener('DOMContentLoaded', installCarteleraProtectedSelectionGuard);
// ========== FIN PROTECCION DE SELECCION EN CARTELERA ADMIN ==========
