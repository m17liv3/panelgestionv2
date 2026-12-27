/* M17LIV3 - tareas personalizables y contador de agenda. */
(function(){
  'use strict';
  var TASK='m17_tasks', ASSIGN='m17_task_assignments';
  var labels={pending:'Pendiente',requested:'Cambio solicitado',in_progress:'En proceso',done:'Completada',not_applicable:'No aplica'};
  var states=Object.keys(labels);
  var st={tasks:[],assignments:[],ready:false,loading:false,error:'',archived:false,taskId:'',status:'all',search:'',limit:60,clientId:'',form:null,busy:false,epoch:0};
  var visitsBusy=false, visitSerial=0, refreshSerial=0, activeLoad=null;
  var $=function(id){return document.getElementById(id)};
  var safe=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(m){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]})};
  function num(v){return Number(v||0).toLocaleString('es-ES')}
  function readableDate(v){if(!v)return '';var d=String(v).slice(0,10).split('-');return d.length===3?d.reverse().join('/'):''}
  function norm(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()}
  function matches(c,term){return !term||norm([c.name,c.clientCode,c.user,c.phone].join(' ')).includes(norm(term))}
  function currentClients(){return Array.isArray(clients)?clients:[]}
  function clientMap(){return new Map(currentClients().map(function(c){return [String(c.id),c]}))}
  function authActive(){return !document.body.classList.contains('auth-locked') && !!($('appPage') && $('appPage').classList.contains('active'))}
  function taskById(id){return st.tasks.find(function(t){return String(t.id)===String(id)})}
  function taskAssignments(id){return st.assignments.filter(function(a){return String(a.task_id)===String(id)})}
  function counts(list){var out={all:list.length,pending:0,requested:0,in_progress:0,done:0,not_applicable:0};list.forEach(function(a){if(states.includes(a.status))out[a.status]++});return out}
  function statusOptions(value){return states.map(function(k){return '<option value="'+k+'"'+(value===k?' selected':'')+'>'+labels[k]+'</option>'}).join('')}
  function isOpen(){return !!($('m17TaskSheet')&&$('m17TaskSheet').getAttribute('aria-hidden')==='false')}
  function msg(v,type){if(typeof showToast==='function')showToast(v,type)}
  function schemaHint(){return 'Tareas no disponibles. Comprueba la conexión o ejecuta la actualización SQL de M17LIV3 en Supabase.'}
  function visibleTasks(){return st.tasks.filter(function(t){return !!t.archived===st.archived && (!st.clientId||st.assignments.some(function(a){return String(a.task_id)===String(t.id)&&String(a.client_id)===st.clientId}))})}
  function prepareSelection(){var list=visibleTasks();if(!list.some(function(t){return String(t.id)===st.taskId}))st.taskId=list.length?String(list[0].id):''}
  async function fetchPages(table,order){
    var db=initSupabase(), offset=0, limit=500, total=null, out=[];
    while(true){
      var query=db.from(table).select('*',offset===0?{count:'exact'}:undefined);
      order.forEach(function(k){query=query.order(k,{ascending:true})});
      var result=await query.range(offset,offset+limit-1);
      if(result.error)throw result.error;
      if(offset===0&&typeof result.count==='number')total=result.count;
      var page=result.data||[];out=out.concat(page);offset+=page.length;
      if(!page.length||(total!==null?offset>=total:page.length<limit))return out;
    }
  }
  async function load(){
    if(activeLoad)return activeLoad;
    var epoch=st.epoch, serial=++refreshSerial;
    st.loading=true;
    if(isOpen()&&!st.form)render();
    dashboard();
    var run=Promise.resolve().then(async function(){
      try{
        if(!USE_SUPABASE)throw Error('Esta función requiere Supabase');
        var result=await Promise.all([fetchPages(TASK,['created_at','id']),fetchPages(ASSIGN,['task_id','client_id'])]);
        if(epoch!==st.epoch||serial!==refreshSerial)return false;
        st.tasks=result[0].slice().reverse();st.assignments=result[1];st.ready=true;st.error='';
        prepareSelection();return true;
      }catch(e){
        if(epoch===st.epoch&&serial===refreshSerial){st.ready=false;st.error=schemaHint();console.warn('Tareas M17: no disponibles',e&&e.code)}
        return false;
      }finally{
        if(epoch===st.epoch&&serial===refreshSerial){
          st.loading=false;activeLoad=null;dashboard();refreshClientInline();
          if(isOpen()&&!st.form)render();
        }
      }
    });
    activeLoad=run;
    return run;
  }
  function dashboard(){
    var pending=$('m17HomePending'),hint=$('m17HomeTasksHint');
    if(!pending||!hint)return;
    if(!st.ready){pending.textContent='—';hint.textContent=st.loading?'Cargando seguimiento…':st.error?'Seguimiento no disponible':'Sin datos';return}
    var allowed=new Set(st.tasks.filter(function(t){return !t.archived&&t.show_dashboard}).map(function(t){return String(t.id)}));
    var all=st.assignments.filter(function(a){return allowed.has(String(a.task_id))});
    var c=counts(all);pending.textContent=num(c.pending+c.requested+c.in_progress);
    hint.textContent=num(allowed.size)+' '+(allowed.size===1?'tarea activa':'tareas activas')+' · '+num(c.done)+' completadas';
  }
  async function loadVisits(){
    if(!authActive()||visitsBusy||!USE_SUPABASE)return;
    var epoch=st.epoch, serial=++visitSerial;visitsBusy=true;
    var today=$('m17VisitsToday'),total=$('m17VisitsTotal'),hint=$('m17VisitsHint');
    try{
      var result=await initSupabase().rpc('m17_agenda_stats');
      if(result.error)throw result.error;
      if(epoch!==st.epoch||serial!==visitSerial)return;
      var d=result.data;
      if(Array.isArray(d))d=d[0];
      if(!d||!Number.isFinite(Number(d.today))||!Number.isFinite(Number(d.total)))throw Error('Respuesta inválida');
      today.textContent=num(d.today);total.textContent=num(d.total);hint.textContent='Horario peninsular · actualiza automáticamente';
    }catch(e){
      if(epoch===st.epoch&&serial===visitSerial){today.textContent='—';total.textContent='—';hint.textContent='Contador no disponible';}
    }finally{if(epoch===st.epoch&&serial===visitSerial)visitsBusy=false}
  }
  function onLogin(){load();loadVisits()}
  function reset(){
    st.epoch++;refreshSerial++;visitSerial++;activeLoad=null;visitsBusy=false;
    st.tasks=[];st.assignments=[];st.ready=false;st.loading=false;st.error='';st.archived=false;st.taskId='';st.status='all';st.search='';st.clientId='';st.form=null;st.busy=false;st.limit=60;
    if($('m17TaskBody'))$('m17TaskBody').innerHTML='';
    if($('m17VisitsToday'))$('m17VisitsToday').textContent='—';
    if($('m17VisitsTotal'))$('m17VisitsTotal').textContent='—';
    if($('m17VisitsHint'))$('m17VisitsHint').textContent='Cargando contador…';
    var field=$('lPass'),toggle=$('m17PassToggle');
    if(field&&toggle){field.type='password';toggle.textContent='Mostrar';toggle.setAttribute('aria-label','Mostrar contraseña');toggle.setAttribute('aria-pressed','false')}
    dashboard();
  }
  function open(clientId){
    if(!authActive())return;
    if(st.busy)return;
    closeAllNavigationPanels();setBottomNavActive('tasks');
    st.form=null;st.archived=false;st.clientId=clientId?String(clientId):'';st.status='all';st.search='';st.limit=60;
    prepareSelection();render();openSheet('m17TaskSheet','m17TaskOverlay');load();
  }
  function close(){
    if(st.busy)return;
    st.form=null;st.clientId='';closeSheet('m17TaskSheet','m17TaskOverlay');
    // La navegación actual queda tal como estaba antes de abrir la hoja.
    var main=$('mainScroll');setBottomNavActive(main&&main.classList.contains('clientsViewActive')?'clients':'home');
  }
  function render(){
    var box=$('m17TaskBody');if(!box)return;
    if(st.form){renderForm();return}
    $('m17TaskHeader').textContent='Tareas de clientes';
    if(!st.ready){
      box.innerHTML='<div class="m17TaskEmpty" role="status">'+safe(st.loading?'Cargando tareas…':st.error||'Cargando seguimiento…')+'</div><button type="button" class="m17SecondaryBtn" onclick="M17Tasks.reload()" '+(st.loading?'disabled':'')+'>Volver a cargar</button>';
      return;
    }
    prepareSelection();var list=visibleTasks(), active=taskById(st.taskId);
    var client=clientMap().get(st.clientId);
    var context=st.clientId?'<div class="m17TaskContext">Cliente: '+safe(client?client.name:'No disponible')+' <button type="button" onclick="M17Tasks.clearClient()">Ver todos</button></div>':'';
    var html=context+'<div class="m17TaskToolbar"><button class="m17PrimaryBtn" type="button" onclick="M17Tasks.newTask()">+ Nueva tarea</button><button type="button" class="m17SecondaryBtn" onclick="M17Tasks.reload()" '+(st.loading?'disabled':'')+'>Actualizar</button></div>'+
      '<div class="m17TaskTabs"><button type="button" class="'+(!st.archived?'selected':'')+'" onclick="M17Tasks.setArchiveView(false)">Activas</button><button type="button" class="'+(st.archived?'selected':'')+'" onclick="M17Tasks.setArchiveView(true)">Archivadas</button></div>';
    if(!st.archived&&!st.tasks.some(function(t){return norm(t.title).includes('deadplayer25')})){
      html+='<button type="button" class="m17RetirementShortcut" onclick="M17Tasks.retirement()">Preparar tarea: retirar DeadPlayer25</button>';
    }
    if(!list.length){box.innerHTML=html+'<div class="m17TaskEmpty">'+(st.archived?'No hay tareas archivadas.':'No hay tareas en este grupo. Crea una para iniciar el seguimiento.')+'</div>';return}
    html+='<label class="m17TaskLabel" for="m17TaskSelector">Seleccionar tarea</label><select class="m17TaskSelect" id="m17TaskSelector" onchange="M17Tasks.selectTask(this.value)">'+list.map(function(t){return '<option value="'+safe(t.id)+'"'+(String(t.id)===st.taskId?' selected':'')+'>'+safe(t.title)+'</option>'}).join('')+'</select>';
    if(!active){box.innerHTML=html;return}
    var relevant=taskAssignments(active.id).filter(function(a){return !st.clientId||String(a.client_id)===st.clientId});
    var c=counts(relevant);
    html+='<div class="m17TaskTitleRow"><div><h4>'+safe(active.title)+'</h4>'+
      (active.description?'<p>'+safe(active.description)+'</p>':'')+(active.due_date?'<small>Fecha límite · '+safe(readableDate(active.due_date))+'</small>':'')+'</div></div>'+
      '<div class="m17TaskToolbar"><button type="button" class="m17SecondaryBtn" onclick="M17Tasks.editTask()">Editar / asignar</button><button type="button" class="m17SecondaryBtn" onclick="M17Tasks.archiveTask()">'+(active.archived?'Reactivar':'Archivar')+'</button></div>'+
      '<div class="m17Progress"><div><span>Resueltas (completadas o no aplica)</span><strong>'+num(c.done+c.not_applicable)+' / '+num(c.all)+'</strong></div><div class="m17ProgressTrack"><i style="width:'+(c.all?Math.round(100*(c.done+c.not_applicable)/c.all):0)+'%"></i></div></div>'+
      '<div class="m17TaskCounts">'+['all','pending','requested','in_progress','done','not_applicable'].map(function(key){return '<button type="button" data-status="'+key+'" class="m17Count m17Status-'+key+(st.status===key?' selected':'')+'" onclick="M17Tasks.setStatusFilter(this.dataset.status)"><strong>'+num(c[key])+'</strong><span>'+safe(key==='all'?'Todos':labels[key])+'</span></button>'}).join('')+'</div>'+
      '<div class="m17TaskSearch"><input type="search" id="m17TaskQuery" placeholder="Buscar cliente" aria-label="Buscar cliente asignado" value="'+safe(st.search)+'" oninput="M17Tasks.search(this.value)"/><select id="m17TaskStatus" aria-label="Filtrar por estado" onchange="M17Tasks.setStatusFilter(this.value)"><option value="all">Todos los estados</option>'+statusOptions(st.status)+'</select></div>'+
      '<div id="m17TaskResults"></div>';
    box.innerHTML=html;
    $('m17TaskStatus').value=st.status;renderResults();
  }
  function renderResults(){
    var box=$('m17TaskResults');if(!box)return;
    var t=taskById(st.taskId);if(!t)return;
    var map=clientMap();
    var rows=taskAssignments(t.id).filter(function(a){
      if(st.clientId&&String(a.client_id)!==st.clientId)return false;
      if(st.status!=='all'&&a.status!==st.status)return false;
      var c=map.get(String(a.client_id));return !st.search||(c?matches(c,st.search):norm(a.client_id).includes(norm(st.search)));
    });
    rows.sort(function(a,b){var x=map.get(String(a.client_id)),y=map.get(String(b.client_id));return String(x?x.name:a.client_id).localeCompare(String(y?y.name:b.client_id),'es')});
    var html='<p class="m17TaskResultCount">'+num(rows.length)+' '+(rows.length===1?'cliente':'clientes')+'</p>';
    rows.slice(0,st.limit).forEach(function(a){
      var c=map.get(String(a.client_id));var info=c?[c.clientCode,c.user].filter(Boolean).join(' · '):'Registro histórico';
      html+='<div class="m17Assignment"><div class="m17AssignmentInfo"><strong>'+safe(c?c.name:'Cliente no disponible')+'</strong><small>'+safe(info)+'</small>'+(c?'<button class="m17TextBtn" type="button" data-client="'+safe(a.client_id)+'" onclick="M17Tasks.viewClient(this.dataset.client)">Ver ficha</button>':'')+'</div>'+
      '<select aria-label="Estado de '+safe(c?c.name:'cliente')+'" class="m17TaskState m17Status-'+safe(a.status)+'" data-task="'+safe(a.task_id)+'" data-client="'+safe(a.client_id)+'" onchange="M17Tasks.changeStatus(this)" '+(t.archived||st.busy?'disabled':'')+'>'+statusOptions(a.status)+'</select></div>';
    });
    if(!rows.length)html+='<div class="m17TaskEmpty">No hay clientes con esta selección.</div>';
    if(rows.length>st.limit)html+='<button type="button" class="m17SecondaryBtn m17More" onclick="M17Tasks.more()">Ver más clientes ('+num(rows.length-st.limit)+')</button>';
    box.innerHTML=html;
  }
  function setStatusFilter(v){st.status=states.includes(v)?v:'all';st.limit=60;var select=$('m17TaskStatus');if(select)select.value=st.status;document.querySelectorAll('.m17Count').forEach(function(el){el.classList.toggle('selected',el.dataset.status===st.status)});renderResults()}
  function selectTask(v){st.taskId=String(v);st.status='all';st.search='';st.limit=60;render()}
  function setArchiveView(v){st.archived=!!v;st.status='all';st.search='';st.limit=60;prepareSelection();render()}
  function clearClient(){st.clientId='';prepareSelection();render()}
  function search(v){st.search=v;st.limit=60;renderResults()}
  function more(){st.limit+=60;renderResults()}
  function newTask(clientId,retire){
    if(!st.ready||st.busy)return;
    var id=clientId?String(clientId):st.clientId;
    st.form={id:'',title:retire?'Desinstalar DeadPlayer25':'',description:retire?'Confirmar que el cliente ha eliminado DeadPlayer25 de todos sus TV Box, Android TV u otros dispositivos. Si nunca la tuvo instalada, marcar No aplica.':'',due:'',dashboard:true,scope:id?'single':'all',selected:new Set(id?[id]:[]),term:'',limit:60};renderForm()
  }
  function retirement(){newTask('',true)}
  function editTask(){
    var t=taskById(st.taskId);if(!t||st.busy)return;
    st.form={id:String(t.id),title:t.title,description:t.description||'',due:t.due_date||'',dashboard:!!t.show_dashboard,scope:'none',selected:new Set(),term:'',limit:60};renderForm()
  }
  function formCapture(){
    var f=st.form;if(!f)return;
    ['Title','Description','Due'].forEach(function(k){var el=$('m17Form'+k);if(el)f[k.toLowerCase()]=el.value});
    if($('m17FormDashboard'))f.dashboard=$('m17FormDashboard').checked;
  }
  function renderForm(){
    var f=st.form,box=$('m17TaskBody');if(!f||!box)return;
    $('m17TaskHeader').textContent=f.id?'Editar tarea':'Nueva tarea';
    box.innerHTML='<form class="m17TaskForm" onsubmit="event.preventDefault();M17Tasks.saveForm()">'+
      '<button class="m17TextBtn" type="button" onclick="M17Tasks.cancelForm()">‹ Volver a tareas</button>'+
      '<label for="m17FormTitle">Nombre de la tarea</label><input id="m17FormTitle" required maxlength="160" placeholder="Ej. Instalar nueva app" value="'+safe(f.title)+'"/>'+
      '<label for="m17FormDescription">Descripción (opcional)</label><textarea id="m17FormDescription" maxlength="2000" rows="3" placeholder="Instrucciones para la comprobación">'+safe(f.description)+'</textarea>'+
      '<label for="m17FormDue">Fecha límite (opcional)</label><input type="date" id="m17FormDue" value="'+safe(f.due)+'"/>'+
      '<label class="m17Check"><input type="checkbox" id="m17FormDashboard" '+(f.dashboard?'checked':'')+'/> Mostrar en el panel principal</label>'+
      '<label for="m17FormScope">'+(f.id?'Añadir asignaciones (opcional)':'Asignar a')+'</label><select id="m17FormScope" onchange="M17Tasks.setScope(this.value)">'+
      (f.id?'<option value="none">Mantener asignaciones actuales</option>':'')+'<option value="all">Todos los clientes</option><option value="selected">Clientes seleccionados</option><option value="single">Un cliente concreto</option></select>'+
      '<div id="m17AssignPicker"></div><p class="m17FormHint" id="m17FormHint" role="status"></p>'+
      '<button id="m17FormSave" class="m17PrimaryBtn" type="submit">'+(f.id?'Guardar cambios':'Crear tarea')+'</button><button class="m17SecondaryBtn" type="button" onclick="M17Tasks.cancelForm()">Cancelar</button></form>';
    $('m17FormScope').value=f.scope;renderPicker();
  }
  function setScope(value){
    formCapture();var f=st.form;if(!f)return;f.scope=value;f.selected.clear();f.term='';f.limit=60;renderPicker()
  }
  function renderPicker(){
    var b=$('m17AssignPicker'),f=st.form;if(!b||!f)return;
    if(f.scope==='all'){b.innerHTML='<div class="m17TaskEmpty">Se '+(f.id?'añadirán los clientes que aún no estén asignados. Los estados existentes se conservan.':'asignará a todos los clientes actuales accesibles en Supabase.')+'</div>';return}
    if(f.scope==='none'){b.innerHTML='';return}
    b.innerHTML='<input id="m17PickerSearch" type="search" placeholder="Nombre, ID, usuario o teléfono" aria-label="Buscar para asignar" value="'+safe(f.term)+'" oninput="M17Tasks.pickerSearch(this.value)"/><div id="m17PickerCount"></div><div id="m17PickerList"></div>';
    renderPickerRows();
  }
  function renderPickerRows(){
    var f=st.form,box=$('m17PickerList');if(!f||!box)return;
    var existing=new Set(f.id?taskAssignments(f.id).map(function(a){return String(a.client_id)}):[]);
    var rows=currentClients().filter(function(c){return !existing.has(String(c.id))&&matches(c,f.term)});
    rows=rows.slice().sort(function(a,b){return String(a.name||'').localeCompare(String(b.name||''),'es')});
    var html=rows.slice(0,f.limit).map(function(c){
      var id=String(c.id);return '<label class="m17PickerRow"><input type="'+(f.scope==='single'?'radio':'checkbox')+'" name="m17Picker" data-client="'+safe(id)+'" '+(f.selected.has(id)?'checked':'')+' onchange="M17Tasks.pick(this)"/><span><strong>'+safe(c.name||'Sin nombre')+'</strong><small>'+safe([c.clientCode,c.user].filter(Boolean).join(' · '))+'</small></span></label>';
    }).join('');
    if(!rows.length)html='<div class="m17TaskEmpty">No hay clientes disponibles con esa búsqueda.</div>';
    if(rows.length>f.limit)html+='<button type="button" class="m17SecondaryBtn m17More" onclick="M17Tasks.pickerMore()">Ver más</button>';
    box.innerHTML=html;$('m17PickerCount').textContent=num(f.selected.size)+' seleccionados · '+num(rows.length)+' disponibles';
  }
  function pickerSearch(value){st.form.term=value;st.form.limit=60;renderPickerRows()}
  function pickerMore(){st.form.limit+=60;renderPickerRows()}
  function pick(el){
    var f=st.form;if(!f)return;var id=el.dataset.client;
    if(f.scope==='single'){f.selected.clear();if(el.checked)f.selected.add(id)}
    else if(el.checked)f.selected.add(id);else f.selected.delete(id);
    if(f.scope==='single')renderPickerRows();else if($('m17PickerCount'))$('m17PickerCount').textContent=num(f.selected.size)+' seleccionados';
  }
  function cancelForm(){if(st.busy)return;st.form=null;render()}
  async function saveForm(){
    if(st.busy||!st.ready||!st.form)return;
    formCapture();var f=st.form,hint=$('m17FormHint'),btn=$('m17FormSave');
    if(!f.title.trim()){hint.textContent='Escribe el nombre de la tarea.';return}
    if((f.scope==='single'||f.scope==='selected')&&!f.selected.size){hint.textContent='Selecciona al menos un cliente.';return}
    if(f.scope==='all'&&!window.confirm(f.id?'¿Añadir a todos los clientes que todavía no tienen esta tarea?':'¿Crear esta tarea para todos los clientes actuales?'))return;
    st.busy=true;var epoch=st.epoch;btn.disabled=true;hint.textContent='Guardando…';
    try{
      if(activeLoad)await activeLoad;
      if(epoch!==st.epoch)return;
      if(!st.ready)throw Error('Tareas no disponibles. Vuelve a cargar.');
      var r=await initSupabase().rpc('m17_save_task',{p_task_id:f.id||null,p_title:f.title.trim(),p_description:f.description,p_due_date:f.due||null,p_show_dashboard:f.dashboard,p_all_clients:f.scope==='all',p_client_ids:(f.scope==='selected'||f.scope==='single')?Array.from(f.selected):[]});
      if(r.error)throw r.error;if(epoch!==st.epoch)return;
      st.form=null;st.taskId=String(r.data);st.archived=!!(f.id&&taskById(f.id)&&taskById(f.id).archived);st.status='all';st.search='';st.limit=60;st.busy=false;
      await load();msg(f.id?'Tarea actualizada':'Tarea creada');
    }catch(e){if(epoch===st.epoch){hint.textContent='No se ha guardado. '+(e.message||'Comprueba la conexión.');msg('No se pudo guardar la tarea','error')}}
    finally{if(epoch===st.epoch){st.busy=false;if(btn)btn.disabled=false}}
  }
  async function archiveTask(){
    var t=taskById(st.taskId);if(!t||st.busy||!st.ready)return;
    if(st.loading){msg('Espera a que termine la actualización','warning');return}
    if(!window.confirm(t.archived?'¿Reactivar esta tarea?':'¿Archivar esta tarea? Se conservarán las asignaciones y sus estados.'))return;
    st.busy=true;var epoch=st.epoch;
    try{var r=await initSupabase().from(TASK).update({archived:!t.archived}).eq('id',t.id).select('id').single();if(r.error)throw r.error;if(epoch!==st.epoch)return;
      st.archived=!t.archived;st.busy=false;await load();msg(st.archived?'Tarea archivada':'Tarea reactivada');
    }catch(e){if(epoch===st.epoch)msg('No se pudo cambiar el estado de la tarea','error')}
    finally{if(epoch===st.epoch)st.busy=false}
  }
  async function changeStatus(el){
    var id=String(el.dataset.task),cid=String(el.dataset.client),v=el.value;
    var a=st.assignments.find(function(row){return String(row.task_id)===id&&String(row.client_id)===cid});var t=taskById(id);
    if(!a||!t||t.archived||!st.ready||st.busy||!states.includes(v)){if(a)el.value=a.status;return}
    if(a.status===v)return;
    if(st.loading){el.value=a.status;msg('Espera a que termine la actualización','warning');return}
    var epoch=st.epoch,previous=a.status;st.busy=true;el.disabled=true;
    try{
      var r=await initSupabase().from(ASSIGN).update({status:v}).eq('task_id',id).eq('client_id',cid).select('task_id,client_id,status,updated_at').single();
      if(r.error)throw r.error;if(epoch!==st.epoch)return;
      Object.assign(a,r.data);st.busy=false;dashboard();refreshClientInline();if(isOpen()&&!st.form)render();msg('Estado guardado');
    }catch(e){if(epoch===st.epoch){el.value=previous;msg('No se pudo guardar el estado','error')}}
    finally{if(epoch===st.epoch){st.busy=false;el.disabled=false}}
  }
  function clientPanelInner(id){
    if(!st.ready)return '<p class="m17TaskEmpty">'+safe(st.loading?'Cargando tareas…':st.error||'Seguimiento no disponible')+'</p><button class="m17SecondaryBtn" type="button" onclick="M17Tasks.reload()">Volver a cargar</button>';
    var list=st.assignments.filter(function(a){var t=taskById(a.task_id);return String(a.client_id)===String(id)&&t&&!t.archived});
    var html='<div class="m17ClientTasksList">'+list.map(function(a){
      var t=taskById(a.task_id);return '<div class="m17ClientTask"><div><strong>'+safe(t.title)+'</strong>'+(t.due_date?'<small>Fecha límite · '+safe(readableDate(t.due_date))+'</small>':'')+'</div><select class="m17TaskState m17Status-'+safe(a.status)+'" data-task="'+safe(a.task_id)+'" data-client="'+safe(id)+'" aria-label="Estado de '+safe(t.title)+'" onchange="M17Tasks.changeStatus(this)">'+statusOptions(a.status)+'</select></div>';
    }).join('')+'</div>';
    if(!list.length)html+='<p class="m17TaskEmpty">Este cliente no tiene tareas activas.</p>';
    html+='<button class="m17SecondaryBtn m17ClientTaskBtn" type="button" data-client="'+safe(id)+'" onclick="M17Tasks.open(this.dataset.client)">Gestionar tareas del cliente</button>';
    return html;
  }
  function clientPanelHtml(c){var id=String(c.id);return '<div class="premiumSectionTitle">Tareas del cliente</div><div id="m17ClientTasks" data-client="'+safe(id)+'">'+clientPanelInner(id)+'</div>'}
  function refreshClientInline(){var el=$('m17ClientTasks');if(el)el.innerHTML=clientPanelInner(el.dataset.client)}
  function viewClientFromTask(id){
    var c=clientMap().get(String(id));if(!c)return;
    closeAllNavigationPanels();viewClient(c.id);
  }
  function togglePassword(){
    var field=$('lPass'),button=$('m17PassToggle');if(!field||!button)return;
    var show=field.type==='password';field.type=show?'text':'password';button.textContent=show?'Ocultar':'Mostrar';button.setAttribute('aria-label',show?'Ocultar contraseña':'Mostrar contraseña');button.setAttribute('aria-pressed',String(show))
  }
  function reload(){if(!st.busy){load();loadVisits()}}
  window.M17Tasks={open:open,close:close,onLogin:onLogin,reset:reset,reload:reload,newTask:function(){newTask()},retirement:retirement,editTask:editTask,selectTask:selectTask,setArchiveView:setArchiveView,clearClient:clearClient,search:search,more:more,setStatusFilter:setStatusFilter,setScope:setScope,pickerSearch:pickerSearch,pickerMore:pickerMore,pick:pick,cancelForm:cancelForm,saveForm:saveForm,archiveTask:archiveTask,changeStatus:changeStatus,clientPanelHtml:clientPanelHtml,viewClient:viewClientFromTask,togglePassword:togglePassword};
  document.addEventListener('visibilitychange',function(){if(!document.hidden&&authActive())loadVisits()});
  setInterval(function(){if(authActive()&&!document.hidden)loadVisits()},120000);
})();
