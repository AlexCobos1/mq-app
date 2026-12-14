/* ==================================================================
   vistas.js — Gráfico, modales y funciones de render
   ------------------------------------------------------------------
   Todo lo que dibuja en pantalla: el gráfico SVG, el sistema de
   modales (reemplaza los MsgBox de VBA) y las funciones render* de
   cada pestaña. No engancha eventos de botones (eso vive en app.js).
   Depende de datos.js y logica.js — cárgalo después de ambos.
   ================================================================== */

/* ---------------- Gráfico "Producción por hora" (SVG a mano, sin librerías) ---------------- */
function niceCeil(v){
  if (v <= 10) return Math.max(4, Math.ceil(v));
  const magnitude = Math.pow(10, Math.floor(Math.log10(v)));
  const norm = v / magnitude;
  const niceNorm = norm <= 1 ? 1 : (norm <= 2 ? 2 : (norm <= 5 ? 5 : 10));
  return niceNorm * magnitude;
}
function fmtCompact(v){
  if (Math.abs(v) >= 1000) return (v/1000).toLocaleString('es-CO',{maximumFractionDigits:1}) + 'k';
  return Math.round(v).toLocaleString('es-CO');
}

function renderChartHoras(horas){
  const container = document.getElementById('chartHoras');
  const w = Math.max(280, container.clientWidth || 460);
  const h = 230;
  const padL = 36, padR = 10, padT = 12, padB = 22;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const maxVal = Math.max(1, ...horas.map(d=>Math.max(d.real, d.plan)));
  const niceMax = niceCeil(maxVal);
  const n = horas.length;

  const xFor = i => padL + (n<=1? 0 : innerW * i/(n-1));
  const yFor = v => padT + innerH - (innerH * Math.min(v,niceMax)/niceMax);
  const pathFor = key => horas.map((d,i)=>(i===0?'M':'L')+xFor(i).toFixed(1)+' '+yFor(d[key]).toFixed(1)).join(' ');

  let gridLines = '';
  for(let s=0;s<=4;s++){
    const v = niceMax*s/4;
    const y = yFor(v);
    gridLines += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${w-padR}" y2="${y.toFixed(1)}" stroke="#E3DCF9" stroke-width="1"/>`;
    gridLines += `<text x="${padL-6}" y="${(y+3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#9891C0" font-family="Inter,sans-serif">${fmtCompact(v)}</text>`;
  }
  let xLabels = '';
  horas.forEach((d,i)=>{
    if (i % 3 === 0 || i === n-1){
      const hh = ((d.hora % 24) + 24) % 24;
      xLabels += `<text x="${xFor(i).toFixed(1)}" y="${h-6}" text-anchor="middle" font-size="9.5" fill="#9891C0" font-family="Inter,sans-serif">${String(hh).padStart(2,'0')}:00</text>`;
    }
  });

  const areaPath = `${pathFor('real')} L ${xFor(n-1).toFixed(1)} ${(padT+innerH).toFixed(1)} L ${xFor(0).toFixed(1)} ${(padT+innerH).toFixed(1)} Z`;

  let dots = '';
  horas.forEach((d,i)=>{
    const hh = ((d.hora % 24) + 24) % 24;
    // Puntos del Plan en Dorado
    dots += `<circle cx="${xFor(i).toFixed(1)}" cy="${yFor(d.plan).toFixed(1)}" r="2.4" fill="#F59E0B"><title>${String(hh).padStart(2,'0')}:00 · Plan ${fmtInt(d.plan)} u.</title></circle>`;
    // Puntos del Real en Magenta
    dots += `<circle cx="${xFor(i).toFixed(1)}" cy="${yFor(d.real).toFixed(1)}" r="2.6" fill="#E11D48"><title>${String(hh).padStart(2,'0')}:00 · Real ${fmtInt(d.real)} u.</title></circle>`;
  });

  container.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="Producción real vs plan por hora">
    <defs>
      <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
        <!-- Fondo degradado del área Real en Magenta -->
        <stop offset="0%" stop-color="#E11D48" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="#E11D48" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${gridLines}
    <path d="${areaPath}" fill="url(#areaFill)" stroke="none"/>
    <!-- Línea punteada del Plan en Dorado -->
    <path d="${pathFor('plan')}" fill="none" stroke="#F59E0B" stroke-width="2" stroke-dasharray="5 4" stroke-linecap="round"/>
    <!-- Línea sólida del Real en Magenta -->
    <path d="${pathFor('real')}" fill="none" stroke="#E11D48" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    ${dots}
    ${xLabels}
  </svg>`;
}

/* ---------------- Sistema de modales (reemplaza los MsgBox de VBA) ---------------- */
let _modalResolve = null;
const ICONS_MODAL = {
  warning: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M12 3l10 18H2L12 3z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 10v4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="17" r=".9" fill="currentColor"/></svg>',
  error:   '<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M9 9l6 6M15 9l-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  success: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  info:    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M12 8v5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="16" r="1" fill="currentColor"/></svg>',
};
function mostrarModal({icon='info', title, message, buttons}){
  return new Promise(resolve=>{
    _modalResolve = resolve;
    const overlay = document.getElementById('modalOverlay');
    const iconEl = document.getElementById('modalIcon');
    iconEl.className = 'modal-icon ' + icon;
    iconEl.innerHTML = ICONS_MODAL[icon] || ICONS_MODAL.info;
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalMsg').textContent = message;
    const actions = document.getElementById('modalActions');
    actions.innerHTML = '';
    (buttons || [{label:'Entendido', value:true, primary:true}]).forEach(b=>{
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-sm ' + (b.primary ? 'btn-primary' : 'btn-ghost');
      btn.textContent = b.label;
      btn.onclick = ()=>{ cerrarModal(); resolve(b.value); };
      actions.appendChild(btn);
    });
    overlay.classList.add('show');
  });
}
function cerrarModal(){ document.getElementById('modalOverlay').classList.remove('show'); }
function modalAlerta(title, message){ return mostrarModal({icon:'warning', title, message}); }
function modalError(title, message){ return mostrarModal({icon:'error', title, message}); }
function modalExito(title, message){ return mostrarModal({icon:'success', title, message, buttons:[{label:'Listo', value:true, primary:true}]}); }
function modalConfirmar(title, message){
  return mostrarModal({icon:'warning', title, message, buttons:[
    {label:'Cancelar', value:false, primary:false},
    {label:'Sí, guardar', value:true, primary:true},
  ]});
}

/* ---------------- Helpers de presentación (pills, filas) ---------------- */
function pillHtml(estado){

  const map = {

    'NO CUMPLE':'atrasado',

    'CUMPLE':'entiempo',

    'SUPERA':'adelantado',

    'SIN REGISTRO':'enriesgo'

  };

  return `
    <span class="pill ${map[estado] || 'enriesgo'}">
      ${estado}
    </span>
  `;

}
function rowFlagClass(estado){

  const map = {

    'NO CUMPLE':
      'row-flag-atrasado',

    'CUMPLE':
      'row-flag-entiempo',

    'SUPERA':
      'row-flag-adelantado',

    'SIN REGISTRO':
      'row-flag-enriesgo'

  };

  return map[estado] || '';

}
/* ---------------- Render — Dashboard ---------------- */
function renderKPIs(d){
  const kpis = [
    { lbl:'Unidades producidas', val: fmtInt(d.unidadesProducidas), hint:'Hoy', accent:'var(--purple-400)' },
    { lbl:'Plan del día',        val: fmtInt(d.planDelDia),         hint:'Unidades esperadas', accent:'var(--blue-400)' },
    { lbl:'Cumplimiento',        val: fmtPct0(d.cumplimientoGlobal),hint:'Real / plan', accent:'var(--st-entiempo)' },
    { lbl:'Registros',           val: fmtInt(d.registros),          hint:'Capturas de hoy', accent:'var(--blue-500)' },
    { lbl:'Líneas activas',      val: fmtInt(d.lineasActivas),      hint:`de ${LINEAS.length} líneas`, accent:'var(--purple-500)' },
    {lbl:'NO CUMPLEN UPH',       val: fmtInt(d.lineasNoCumplen),    hint:'Líneas por debajo del objetivo hora', accent:'var(--st-atrasado)' },
 
];

  document.getElementById('kpiGrid').innerHTML = kpis.map(k=>`
    <div class="kpi-card" style="--accent:${k.accent}">
      <div class="lbl">${k.lbl}</div>
      <div class="val num">${k.val}</div>
      <div class="hint">${k.hint}</div>
    </div>`).join('');
}
/* --- INICIO VISTA: TABLA DASHBOARD CON INICIO REAL --- */
function renderTablaLineas(porLinea){
  const tbody = document.querySelector('#tablaLineas tbody');

  // 1. Filtrar solo las líneas que tengan OP activa (produciendo) o programada en el plan
  const lineasConPrograma = porLinea.filter(row => row.opActiva || row.opProgramada);

  // 2. Si ninguna línea tiene programa cargado, mostrar mensaje informativo
  if (!lineasConPrograma.length){
    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:var(--muted-2); padding:24px;">No hay líneas con órdenes cargadas en el programa.</td></tr>';
    return;
  }

  // 3. Renderizar únicamente las líneas filtradas
  tbody.innerHTML = lineasConPrograma.map(row=>{
    // Celda de OP
    const opCell = row.opActiva
      ? `<span class="strong">${row.opActiva}</span>`
      : (row.opProgramada ? `<span style="color:var(--muted-2); font-style:italic;">Programada: ${row.opProgramada}</span>` : '<span style="color:var(--muted-2);">—</span>');
      
    // NUEVO: Celda de Inicio Real (Formato HH:MM o guión)
    let inicioRealCell = '<span style="color:var(--muted-2);">—</span>';
    if (row.inicioReal) {
      const fechaHora = new Date(row.inicioReal);
      const horaFormateada = String(fechaHora.getHours()).padStart(2, '0') + ':' + String(fechaHora.getMinutes()).padStart(2, '0');
      inicioRealCell = `<span style="color:var(--st-entiempo); font-weight:700;">${horaFormateada}</span>`;
    }

    return `<tr class="${rowFlagClass(row.estado)}">
      <td class="tag-line"><span class="sw"></span>${row.linea}</td>
      <td>${opCell}</td>
      <td>${inicioRealCell}</td>
      <td class="num">${fmtInt(row.unidades)}</td>
      <td class="num">${fmtInt(row.plan)}</td>
      <td class="num" style="color:${row.diferencia<0?'var(--st-atrasado)':'var(--ink-soft)'}">${row.diferencia>=0?'+':''}${fmtInt(row.diferencia)}</td>
      <td class="num">${fmtPct0(row.cumplimiento)}</td>
      <td class="num">${fmtInt(row.uphPlan)}</td>
      <td class="num">${fmtInt(row.uphReal)}</td>
      <td>${pillHtml(row.estado)}</td>
    </tr>`;
  }).join('');
}
/* --- FIN VISTA: TABLA DASHBOARD CON INICIO REAL --- */

function renderDashboard(){
  const d = computeDashboard();
  document.getElementById('dashFecha').textContent = fechaTexto(d.fecha);
  renderKPIs(d);
  renderTablaLineas(d.porLinea);
  renderChartHoras(d.horas);
}


/* ---------------- Render — Control Operador ---------------- */
function poblarSelectLineas(selectEl, incluirVacio=true){
  selectEl.innerHTML = (incluirVacio ? '<option value="">Seleccione…</option>' : '') +
    LINEAS.map(l=>`<option value="${l}">${l}</option>`).join('');
}

function obtenerOpsAbiertasPorLinea(linea) {
  if (!linea) return [];
  const lineaNorm = String(linea).trim().toUpperCase();
  const vistos = new Set();
  const resultado = [];

  (state.programacion || []).forEach(p => {
    const cod = String(p.op || '').trim();
    if (String(p.linea || '').trim().toUpperCase() !== lineaNorm) return;
    if (p.cerrada === true || String(p.estado || '').trim().toUpperCase() === 'CERRADA') return;
    if (!cod || vistos.has(cod)) return;
    vistos.add(cod);
    resultado.push(p);
  });

  return resultado;
}

function obtenerOpsOtrasLineasParaDividir(lineaDestino) {
  if (!lineaDestino) return [];
  const lineaNorm = String(lineaDestino).trim().toUpperCase();
  const opsYaEnDestino = new Set(
    obtenerOpsAbiertasPorLinea(lineaDestino).map(p => String(p.op).trim())
  );

  const vistos = new Set();
  const resultado = [];

  (state.programacion || []).forEach(p => {
    const l = String(p.linea || '').trim().toUpperCase();
    const cod = String(p.op || '').trim();
    if (!cod || l === lineaNorm || p.cerrada === true) return;
    if (opsYaEnDestino.has(cod) || vistos.has(cod)) return;
    vistos.add(cod);
    resultado.push(p);
  });

  return resultado;
}

function poblarOpsDeLinea(linea, opPreferida = '') {
  const selectOp = document.getElementById('fOP');
  const ayudaOp = document.getElementById('ayudaOP');
  if (!selectOp) return;

  if (!linea) {
    selectOp.innerHTML = '<option value="">Seleccione una línea primero…</option>';
    selectOp.value = '';
    selectOp.dataset.ultimaValida = '';
    if (ayudaOp) ayudaOp.textContent = '';
    return;
  }

  const opsAbiertas = obtenerOpsAbiertasPorLinea(linea);
  const opsOtras = obtenerOpsOtrasLineasParaDividir(linea);
  const opIniciada = opsAbiertas.find(p => p.iniciada === true);
  const preferidaValida = opPreferida && opsAbiertas.some(p => String(p.op).trim() === String(opPreferida).trim());

  let html = '<option value="">Seleccione OP…</option>';

  if (opsAbiertas.length) {
    const propiasHtml = opsAbiertas.map(p => {
      const cod = String(p.op).trim();
      return `<option value="${cod}">${cod}</option>`;
    }).join('');
    html += `<optgroup label="OPs de ${linea}">${propiasHtml}</optgroup>`;
  }

  if (opsOtras.length) {
    const otrasHtml = opsOtras.map(p => {
      const cod = String(p.op).trim();
      return `<option value="DIV::${cod}">${cod} (${p.linea})</option>`;
    }).join('');
    html += `<optgroup label="Dividir OP de otra línea">${otrasHtml}</optgroup>`;
  }

  html += `<option value="__OTRA_OP__">➕ Escribir OP manualmente…</option>`;
  selectOp.innerHTML = html;

  if (preferidaValida) {
    selectOp.value = String(opPreferida).trim();
  } else if (opIniciada) {
    selectOp.value = String(opIniciada.op).trim();
  } else {
    selectOp.value = '';
  }

  selectOp.dataset.ultimaValida = selectOp.value;

  if (ayudaOp) {
    ayudaOp.textContent = opsAbiertas.length
      ? `${opsAbiertas.length} OP(s) abierta(s) en ${linea}.`
      : `Sin OPs asignadas en ${linea}. Selecciona una de otra línea para dividirla.`;
  }
}

function actualizarOpOptions() {
  const lineaEl = document.getElementById('fLinea');
  const opEl = document.getElementById('fOP');
  const linea = lineaEl ? lineaEl.value : '';
  const opActual = opEl ? opEl.value.trim() : '';
  poblarOpsDeLinea(linea, opActual);
}

function renderMiniHistorico(linea, op){
  const tbody = document.querySelector('#tablaMiniHistorico tbody');
  if (!tbody) return;
  const regs = state.historico
    .filter(r => r.linea === linea && String(r.op).trim() === op)
    .sort((a, b) => b.ts.localeCompare(a.ts))
    .slice(0, 5);

  if (!regs.length){
    tbody.innerHTML = `<tr><td colspan="5" style="color:var(--muted-2); text-align:center; padding:16px;">Sin registros aún para esta OP.</td></tr>`;
    return;
  }

  tbody.innerHTML = regs.map(r => `<tr>
    <td>${r.hora}</td>
    <td class="num">${fmtInt(r.acumulado)}</td>
    <td class="num">${fmtInt(r.cantidadHora)}</td>
    <td>${pillHtml(r.estado)}</td>
    <td>
      <button type="button" class="btn btn-ghost btn-sm" data-del-reg="${r.id}" title="Eliminar captura (Clave Programador)" style="color:#d32f2f; padding:4px 8px;">🗑</button>
    </td>
  </tr>`).join('');

  tbody.querySelectorAll('[data-del-reg]').forEach(btn => {
    btn.addEventListener('click', () => solicitarEliminarRegistro(btn.getAttribute('data-del-reg')));
  });
}

function actualizarReadout(){

  const linea = document.getElementById('fLinea').value;
  const selectOp = document.getElementById('fOP');
  let op = selectOp ? selectOp.value.trim() : '';

  // No reiniciar el select cuando está vacío o en flujo de OP dividida
  const esAccionEspecial = op === '' || op === '__OTRA_OP__' || op.startsWith('DIV::');
  const opsAbiertas = obtenerOpsAbiertasPorLinea(linea);
  const opActualSigueAbierta = op && opsAbiertas.some(p => String(p.op).trim() === op);

  if (linea && !esAccionEspecial && !opActualSigueAbierta) {
    poblarOpsDeLinea(linea);
    op = selectOp ? selectOp.value.trim() : '';
  }

  const progEncontrada = esAccionEspecial ? null : buscarProgramacion(linea, op);
  const prog = (progEncontrada && progEncontrada.cerrada !== true) ? progEncontrada : null;

  const set = (id,val)=>{
    document.getElementById(id).textContent = val;
  };

  if (prog){
    const saldoEl = document.getElementById('cajaSaldo');
    if (saldoEl) saldoEl.value = '';

    const estadoEl = document.getElementById('estadoOpActual');

const contenedorIniciar =
  document.getElementById(
    'contenedorIniciarOp'
  );

if (contenedorIniciar){

  if (
    prog.cerrada === true
  ){
    contenedorIniciar.style.display =
      'none';
  }
  else if (
    prog.iniciada === true
  ){
    contenedorIniciar.style.display =
      'none';
  }
  else{
    contenedorIniciar.style.display =
      'block';
  }

}

if (estadoEl){

  const detalleEl =
    document.getElementById(
      'detalleEstadoOp'
    );

  if (prog.cerrada === true){

  estadoEl.innerHTML =
    '🔴 OP CERRADA';

  estadoEl.style.color =
    '#d32f2f';

}
else if (prog.iniciada === true){

  estadoEl.innerHTML =
    '🟢 OP EN PRODUCCIÓN';

  estadoEl.style.color =
    '#388e3c';

}
else{

  estadoEl.innerHTML =
    '⚪ OP NO INICIADA';

  estadoEl.style.color =
    '#777';


  }

}

   const metaActual = typeof calcularMetaHoraEnPunto === 'function'
      ? calcularMetaHoraEnPunto(linea, prog, new Date())
      : { metaHora: prog.uph, horaCorteLabel: '' };
    const objetivoMostrar = metaActual.metaHora > 0 ? metaActual.metaHora : prog.uph;
    const etiquetaCorte = metaActual.horaCorteLabel ? ` (corte ${metaActual.horaCorteLabel})` : '';

    set('roProducto', prog.producto || '—');
    set('roCantidad', fmtInt(prog.cantidad));
    set('roUph', fmtInt(prog.uph) + ' u/h');
    set('roObjetivoHora', `${fmtInt(objetivoMostrar)}${etiquetaCorte}`);

const estadoHoraEl =
  document.getElementById(
    'roEstadoHora'
  );

if (estadoHoraEl){

  const registrosOp =
    state.historico
      .filter(
        r =>
          r.linea === linea &&
          String(r.op).trim() === op
      )
      .sort(
        (a,b) =>
          b.ts.localeCompare(a.ts)
      );

  const ultimoRegistro =
    registrosOp.length
      ? registrosOp[0]
      : null;

  if (
  ultimoRegistro &&
  ultimoRegistro.estadoHora
){

  if (
    ultimoRegistro.estadoHora === 'NO CUMPLE'
  ){

    estadoHoraEl.innerHTML =
      '❌ NO CUMPLE';

    estadoHoraEl.style.color =
      '#d32f2f';

  }
  else if (
    ultimoRegistro.estadoHora === 'CUMPLE'
  ){

    estadoHoraEl.innerHTML =
      '✅ CUMPLE';

    estadoHoraEl.style.color =
      '#16a34a';

  }
  else if (
    ultimoRegistro.estadoHora === 'SUPERA'
  ){

    estadoHoraEl.innerHTML =
      '🚀 SUPERA';

    estadoHoraEl.style.color =
      '#2563eb';

  }

  estadoHoraEl.style.fontWeight =
    '700';

  estadoHoraEl.style.fontSize =
    '16px';

}
  else{

    estadoHoraEl.textContent =
      '⏳ PENDIENTE';

    estadoHoraEl.style.color =
      '#777';

  }

}


    set('roInicio', horaDecimalATexto(prog.horaInicio));
    set('roFin', horaDecimalATexto(prog.horaInicio + prog.duracion));

   // VISUALIZACIÓN CAJAS (independiente por Línea + OP)
    const undCaja = prog.undPorCaja || 0;
    document.getElementById('infoUnidadesCaja').textContent = undCaja > 0 ? `Unidades x caja: ${undCaja}` : `Unidades x caja: --`;
    document.getElementById('ultimaCaja').value = obtenerUltimaCaja(linea, op, prog.esDividida === true);

  } else {
    const saldoEl = document.getElementById('cajaSaldo');
    if (saldoEl) saldoEl.value = '';
    document.getElementById('infoUnidadesCaja').textContent = `Unidades x caja: --`;
    document.getElementById('ultimaCaja').value = '0';

const estadoEl =
  document.getElementById(
    'estadoOpActual'
  );

if (estadoEl){

  estadoEl.innerHTML =
    '⚪ SIN OP SELECCIONADA';

  estadoEl.style.color =
    '#777';

}

const detalleEl =
  document.getElementById(
    'detalleEstadoOp'
  );

if (detalleEl){
  detalleEl.innerHTML = '';
}

const estadoHoraEl =
  document.getElementById(
    'roEstadoHora'
  );

if (estadoHoraEl){

  estadoHoraEl.textContent =
    '—';

  estadoHoraEl.style.color =
    '#777';

}
    set('roProducto','—');
    set('roCantidad','—');
    set('roUph','—');
    set('roObjetivoHora','—');
    set('roInicio','—');
    set('roFin','—');

  }

  renderMiniHistorico(
    linea,
    op
  );
}
async function manejarSubmitControl(e){
  e.preventDefault();
  ['errLinea','errOP','errAcumulado'].forEach(id=>{
    const el = document.getElementById(id);
    if (el) el.textContent = '';
  });

  const opVal = document.getElementById('fOP').value.trim();
  const cajaActualInput = document.getElementById('cajaActual');
  const cajaSaldoInput = document.getElementById('cajaSaldo');
  const rawCajaIngresada = cajaActualInput ? cajaActualInput.value : '';
  const rawSaldoIngresado = cajaSaldoInput ? cajaSaldoInput.value : '';
  const saldoNum = rawSaldoIngresado !== '' ? Number(rawSaldoIngresado) : 0;

  let obsTexto = (document.getElementById('fObservacion').value || '').trim();
  if (!Number.isNaN(saldoNum) && saldoNum > 0) {
    const etiquetaSaldo = `[Saldo fin OP: ${fmtInt(saldoNum)} und]`;
    if (!obsTexto.includes(etiquetaSaldo)) {
      obsTexto = obsTexto ? `${obsTexto} ${etiquetaSaldo}` : etiquetaSaldo;
    }
  }

  const ultimaCajaAnterior = Number(document.getElementById('ultimaCaja')?.value || 0);
  const cajaActualNum = rawCajaIngresada !== '' ? Number(rawCajaIngresada) : ultimaCajaAnterior;

  const payload = {
    linea: document.getElementById('fLinea').value,
    op: opVal,
    acumuladoStr: document.getElementById('fAcumulado').value,
    usuario: document.getElementById('fUsuario').value,
    observacion: obsTexto,
    cajaAnterior: ultimaCajaAnterior,
    cajaActual: Number.isNaN(cajaActualNum) ? ultimaCajaAnterior : cajaActualNum,
    cajaSaldo: Number.isNaN(saldoNum) ? 0 : saldoNum
  };

  let res = registrarProduccion(payload);

  if (res.ok === 'confirm'){
    const confirmado = await modalConfirmar(res.title, res.message);
    if (!confirmado) return;
    res = registrarProduccion({...payload, forzarSobreproduccion:true});
  }

  if (res.ok === false){
    if (res.title === 'Dato obligatorio' && res.message.indexOf('línea') !== -1) document.getElementById('errLinea').textContent = res.message;
    else if (res.title === 'Dato obligatorio') document.getElementById('errOP').textContent = res.message;
    else if (res.title === 'Dato incorrecto') document.getElementById('errAcumulado').textContent = res.message;
    else if (res.title === 'OP no válida') document.getElementById('errOP').textContent = 'OP no válida para esta línea.';
    if (res.icon === 'error') await modalError(res.title, res.message);
    else await modalAlerta(res.title, res.message);
    return;
  }

  state.usuario = payload.usuario;
  guardarUsuario();
  document.getElementById('fAcumulado').value = '';
  document.getElementById('fObservacion').value = '';

  if (rawCajaIngresada !== '' && payload.op && payload.linea) {
    guardarUltimaCaja(payload.linea, payload.op, rawCajaIngresada);
    document.getElementById('ultimaCaja').value = rawCajaIngresada;
  }
  if (cajaActualInput) cajaActualInput.value = '';
  if (cajaSaldoInput) cajaSaldoInput.value = '';

  renderDashboard();
  renderHistorico();
  actualizarReadout();

  await modalExito('Producción registrada',
    `Registro guardado correctamente.\nCantidad de la hora: ${fmtInt(res.cantidadHora)}\nCumplimiento: ${fmtPct1(res.cumplimiento)}`);

  if (!Number.isNaN(saldoNum) && saldoNum > 0) {
    const cerrarAhora = await modalConfirmar(
      'Cierre de OP con saldo',
      `Registraste un saldo final de ${fmtInt(saldoNum)} unidades para la OP ${payload.op}.\n\n¿Deseas cerrar la OP ahora mismo?`
    );
    if (cerrarAhora) {
      await cerrarOpActual();
    }
  }
}
async function cerrarOpActual(){

  const linea =
    document.getElementById('fLinea').value;

  const op =
    document.getElementById('fOP').value.trim();

  if (!linea || !op){

    await modalAlerta(
      'Seleccione una OP',
      'Debe seleccionar una línea y una OP antes de cerrarla.'
    );

    return;
  }

  const prog =
    buscarProgramacion(
      linea,
      op
    );

  if (!prog){

    await modalError(
      'OP no encontrada',
      'La OP seleccionada ya no existe en Programación.'
    );

    return;
  }

  if (prog.cerrada === true){

    await modalAlerta(
      'OP ya cerrada',
      `La OP ${op} ya se encuentra cerrada.`
    );

    return;
  }

  /* --- INICIO NUEVO CÓDIGO: CANDADO AL CERRAR --- */
  if (prog.iniciada !== true){
    await modalAlerta(
      'OP no iniciada',
      `La OP ${op} no se puede cerrar porque nunca fue iniciada.`
    );
    return;
  }
  /* --- FIN NUEVO CÓDIGO --- */

  const ok =
    await modalConfirmar(
      'Cerrar OP',
      `¿Desea cerrar la OP ${op}?\n\n` +
      `Una vez cerrada no permitirá nuevos registros de producción.`
    );

  if (!ok){
    return;
  }
  prog.cerrada = true;
  prog.fechaCierre =
    new Date().toISOString();
  prog.cerradaPor =
    state.usuario || 'Auxiliar';
  const tramoAbierto =
    state.historialOps.find(
      function(item){
        return (
          item.linea
            .trim()
            .toUpperCase()
          ===
          prog.linea
            .trim()
            .toUpperCase()
          &&
          String(item.op)
            .trim()
          ===
          String(prog.op)
            .trim()
          &&
          item.finReal === null
        );
      }
    );

  if (tramoAbierto){
    tramoAbierto.finReal =
      new Date().toISOString();
    guardarHistorialOps();
  }
  await guardarProgramacion();
  document.getElementById('fOP').value = '';
  actualizarOpOptions();
  actualizarReadout();
  await modalExito(
    'OP cerrada',
    `La OP ${op} fue cerrada correctamente.`
  );
}
/* ---------------- Render — Histórico ---------------- */
function renderHistorico(){
  const tbody = document.querySelector('#tablaHistorico tbody');
  const q = (document.getElementById('buscarHistorico').value || '').trim().toLowerCase();
  let regs = state.historico.slice().sort((a,b)=>b.ts.localeCompare(a.ts));
  if (q){
    regs = regs.filter(r => [r.linea, r.op, r.usuario, r.estado, r.observacion].join(' ').toLowerCase().includes(q));
  }
  if (!regs.length){
    tbody.innerHTML = `<tr><td colspan="15"><div class="empty-state"><b>Sin registros</b>Aún no hay capturas que coincidan con la búsqueda.</div></td></tr>`;
    return;
  }
  tbody.innerHTML = regs.map(r=>`<tr class="${rowFlagClass(r.estado)}">
    <td>${fechaTexto(r.fecha)}</td>
    <td>${r.fechaOperativa ? fechaTexto(r.fechaOperativa) : '-'}</td>
    <td>${r.hora}</td>
    <td class="strong">${r.linea}</td>
    <td>${r.op}</td>
    <td class="num">${fmtInt(r.acumulado)}</td>
    <td>${r.usuario}</td>
    <td>${r.observacion || ''}</td>
    <td class="num">${fmtInt(r.cantidadHora)}</td>
    <td>
      ${
        r.estadoHora === 'NO CUMPLE'
          ? '<span style="color:#d32f2f;font-weight:700;">❌ NO CUMPLE</span>'
          : (
            r.estadoHora === 'CUMPLE'
              ? '<span style="color:#16a34a;font-weight:700;">✅ CUMPLE</span>'
              : (
                r.estadoHora === 'SUPERA'
                  ? '<span style="color:#2563eb;font-weight:700;">🚀 SUPERA</span>'
                  : '-'
              )
          )
      }
    </td>
    <td class="num">${fmtInt(r.planAcumulado)}</td>
    <td class="num" style="color:${r.diferencia<0?'var(--st-atrasado)':'var(--ink-soft)'}">${r.diferencia>=0?'+':''}${fmtInt(r.diferencia)}</td>
    <td class="num">${fmtPct1(r.cumplimiento)}</td>
    <td>${pillHtml(r.estado)}</td>
    <td>
      <button type="button" class="btn btn-ghost btn-sm" data-del-reg="${r.id}" title="Eliminar captura (Clave Programador)" style="color:#d32f2f; padding:4px 8px;">🗑</button>
    </td>
  </tr>`).join('');

  tbody.querySelectorAll('[data-del-reg]').forEach(btn => {
    btn.addEventListener('click', () => solicitarEliminarRegistro(btn.getAttribute('data-del-reg')));
  });
}

function pedirClaveProgramadorModal(mensaje = 'Ingrese la clave de PROGRAMADOR para continuar.'){
  return new Promise(resolve => {
    const overlay = document.getElementById('pinProgramadorOverlay');
    const msgEl = document.getElementById('pinProgramadorMsg');
    const input = document.getElementById('pinProgramadorInput');
    const toggle = document.getElementById('pinProgramadorToggle');
    const errEl = document.getElementById('pinProgramadorError');
    const btnCancel = document.getElementById('pinProgramadorCancel');
    const btnOk = document.getElementById('pinProgramadorOk');

    if (!overlay || !input) { resolve(false); return; }

    msgEl.textContent = mensaje;
    input.value = '';
    input.type = 'password';
    if (toggle) toggle.textContent = '👁️';
    errEl.textContent = '';

    const cerrar = (resultado) => {
      overlay.classList.remove('show');
      input.value = '';
      input.type = 'password';
      if (toggle) toggle.textContent = '👁️';
      errEl.textContent = '';
      btnCancel.onclick = null;
      btnOk.onclick = null;
      overlay.onclick = null;
      input.onkeydown = null;
      resolve(resultado);
    };

    const validar = () => {
      if (input.value.trim() !== ANALISTA_PIN) {
        errEl.textContent = 'Clave de PROGRAMADOR incorrecta.';
        input.focus();
        input.select();
        return;
      }
      cerrar(true);
    };

    btnCancel.onclick = () => cerrar(false);
    btnOk.onclick = validar;
    overlay.onclick = (e) => { if (e.target === overlay) cerrar(false); };
    input.onkeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); validar(); }
      else if (e.key === 'Escape') { e.preventDefault(); cerrar(false); }
    };

    overlay.classList.add('show');
    setTimeout(() => input.focus(), 50);
  });
}

async function solicitarEliminarRegistro(idRegistro){
  const reg = state.historico.find(r => r.id === idRegistro);
  if (!reg) return;

  // 1. Solicitar clave de PROGRAMADOR en modal oculto
  const autorizado = await pedirClaveProgramadorModal('Ingrese la clave de PROGRAMADOR para eliminar esta captura.');
  if (!autorizado) return;

  // 2. Confirmación con el detalle exacto de la captura a borrar
  const detalle =
    `Línea: ${reg.linea}\n` +
    `OP: ${reg.op}\n` +
    `Hora: ${reg.hora}\n` +
    `Unidades registradas: ${fmtInt(reg.cantidadHora)}\n` +
    (reg.observacion ? `Observación: ${reg.observacion}\n` : '') +
    `\nEsta captura se borrará del Histórico, Dashboard y se restaurará la Última Caja.`;

  const ok = await modalConfirmar('Eliminar captura', detalle);
  if (!ok) return;

  // 3. Ejecutar borrado total y recálculo
  const res = await eliminarRegistroHistorico(idRegistro);
  if (!res.ok){
    await modalError('No se pudo eliminar', res.message);
    return;
  }

  // 4. Limpiar campos de captura para evitar que queden valores viejos en pantalla
  const cajaActualEl = document.getElementById('cajaActual');
  const cajaSaldoEl = document.getElementById('cajaSaldo');
  const acumuladoEl = document.getElementById('fAcumulado');
  if (cajaActualEl) cajaActualEl.value = '';
  if (cajaSaldoEl) cajaSaldoEl.value = '';
  if (acumuladoEl) acumuladoEl.value = '';

  // 5. Repintar todo el sistema (Dashboard, KPIs, Gráfico, Histórico, MiniHistórico y Última Caja)
  renderTodo();

  await modalExito(
    'Captura eliminada',
    `La captura de la OP ${reg.op} (${fmtInt(reg.cantidadHora)} u.) fue eliminada de todo el sistema.\nÚltima Caja restaurada a: CJ ${res.ultimaCajaRestaurada}`
  );
}

async function confirmarResetDemo(){
  // 1. Solicitar la clave de analista
  const claveIngresada = prompt(
    'Introduce la clave de analista para borrar el Histórico y la Programación:'
  );

  if (claveIngresada === null) return;

  // 2. Validar clave
  if (claveIngresada.trim() !== ANALISTA_PIN){
    await modalError(
      'Clave incorrecta',
      'La clave ingresada no es válida. No se eliminó ningún dato.'
    );
    return;
  }

  // 3. Confirmación
  const ok = await modalConfirmar(
    'Reiniciar todos los datos',
    'Esta acción eliminará definitivamente:\n\n' +
    '• Todos los registros del Histórico.\n' +
    '• Todas las OP de Programación.\n' +
    '• Los tiempos reales de inicio y cortes.\n\n' +
    '¿Deseas continuar?'
  );

  if (!ok) return;

  try {
    // 4. VACIAR MEMORIA RAM (El estado actual de la app)
    state.historico = [];
    state.programacion = [];
    state.historialOps = [];
    state.cortesTurno = [];
    state.cajas ={};
    state.totalUnidadesTeoricas = 0;

    // 5. DESTRUCCIÓN FORZADA DE CACHÉ FANTASMA (Hard Delete)
    try {
      window.localStorage.removeItem(STORAGE_KEY_HIST);
      window.localStorage.removeItem(STORAGE_KEY_PROG);
      window.localStorage.removeItem(STORAGE_KEY_HISTORIAL_OPS);
      window.localStorage.removeItem(STORAGE_KEY_CORTES);
      window.localStorage.removeItem(STORAGE_KEY_TOTAL_TEORICO);
    } catch(e) {
      console.warn("No se pudo limpiar localStorage directamente", e);
    }

    // 6. GUARDAR ESTADOS VACÍOS PARA SOBREESCRIBIR
    await Promise.all([
      guardarHistorico(),
      guardarProgramacion(),
      guardarHistorialOps(),
      guardarCortesTurno(),
      guardarCajas(),
      guardarTotalTeorico()
    ]);

    // 7. Limpiar la interfaz (Inputs y buscadores)
    const buscador = document.getElementById('buscarHistorico');
    if (buscador) buscador.value = '';

    const formControl = document.getElementById('formControl');
    if (formControl) formControl.reset();

    const formProgramacion = document.getElementById('formProgramacion');
    if (formProgramacion) formProgramacion.reset();

    const duracion = document.getElementById('pDuracion');
    if (duracion) duracion.value = 8;

    // 8. Repintar la pantalla limpia
    renderTodo();

    await modalExito(
      'Sistema reiniciado (Hard Reset)',
      'El Histórico, los tiempos y la Programación se eliminaron de raíz.\n\nEl sistema está limpio y listo para empezar.'
    );

  } catch (error) {
    console.error('Error al reiniciar los datos:', error);
    await modalError('No se pudo reiniciar', 'Ocurrió un error al limpiar la base de datos.');
  }
}

/* ---------------- Render — Programación ---------------- */
function renderProgramacion(){
  const tbody = document.querySelector('#tablaProgramacion tbody');
  if (!state.programacion.length){
    tbody.innerHTML = `<tr><td colspan="9"><div class="empty-state"><b>Sin OP programadas</b>Agrega una OP para habilitar Control Operador.</div></td></tr>`;
    return;
  }
  tbody.innerHTML = state.programacion.map((p,idx)=>`<tr>
    <td>${p.turno || turnoDe(p.horaInicio)}</td>
    <td class="strong">${p.linea}</td>
    <td>${p.op}${p.esDividida ? ' <span style="font-size:10px; color:var(--purple-500); font-weight:700;">(DIVIDIDA)</span>' : ''}</td>
    <td>${p.producto || ''}</td>
    <td class="num">${fmtInt(p.cantidad)}</td>
    <td class="num">${fmtInt(p.uph)}</td>
    <td>${horaDecimalATexto(p.horaInicio)}</td>
    <td>${horaDecimalATexto(p.horaInicio + p.duracion)}</td>
    <td>

${p.cerrada
  ? `
      <span
        style="
          color:#d32f2f;
          font-weight:700;
          cursor:pointer;
          text-decoration:underline;
        "
        title="Reabrir OP"
        data-reopen="${idx}"
      >
        🔴 CERRADA
      </span>
    `
  : `
      <span
        style="
          color:#388e3c;
          font-weight:700;
        "
      >
        🟢 ABIERTA
      </span>
    `
}

<button
  type="button"
  class="btn btn-ghost btn-sm"
  data-del="${idx}"
  title="Eliminar OP"
>
  ✕
</button>

</td>
  </tr>`).join('');
tbody
  .querySelectorAll('[data-reopen]')
  .forEach(btn=>{

    btn.addEventListener(
      'click',
      async ()=>{

        const idx =
          parseInt(
            btn.getAttribute(
              'data-reopen'
            ),
            10
          );

        const p =
          state.programacion[idx];

        const clave =
          prompt(
            'Ingrese la clave de Analista para reabrir la OP'
          );

        if (clave === null){
          return;
        }

        if (
          clave.trim() !== ANALISTA_PIN
        ){

          await modalError(
            'Acceso denegado',
            'La clave de Analista es incorrecta.'
          );

          return;
        }

        const ok =
          await modalConfirmar(
            'Reabrir OP',
            `¿Desea reabrir la OP ${p.op}?`
          );

        if (!ok){
          return;
        }

        p.cerrada = false;

        p.fechaCierre = null;

        p.cerradaPor = null;

        await guardarProgramacion();

        renderProgramacion();

        actualizarOpOptions();

        await modalExito(
          'OP reabierta',
          `La OP ${p.op} fue reabierta correctamente.`
        );

      }
    );

  });
  tbody.querySelectorAll('[data-del]').forEach(btn=>{
    btn.addEventListener('click', async ()=>{
      const idx = parseInt(btn.getAttribute('data-del'),10);
      const p = state.programacion[idx];
      const ok = await modalConfirmar('Eliminar OP', `¿Eliminar la OP ${p.op} de ${p.linea} de Programación?`);
      if (!ok) return;
      state.programacion.splice(idx,1);
      guardarProgramacion();
      renderProgramacion();
      actualizarOpOptions();
    });
  });
}

async function manejarSubmitProgramacion(e){
  e.preventDefault();
  const claveIngresada = prompt(
    'Ingrese la clave de analista para agregar una OP'
  );

  if (claveIngresada === null){
    return;
  }

  if (
    claveIngresada.trim() !== ANALISTA_PIN
  ){
    await modalError(
      'Acceso denegado',
      'La clave de analista es incorrecta.'
    );
    return;
  }
  const linea = document.getElementById('pLinea').value;
  const op = document.getElementById('pOP').value.trim();
  const producto = document.getElementById('pProducto').value.trim();
  const cantidad = Number(document.getElementById('pCantidad').value);
  const uph = Number(document.getElementById('pUph').value);
  const horaInicio = Number(document.getElementById('pInicio').value);
  const duracion = Number(document.getElementById('pDuracion').value) || 8;

  if (!linea || !op || Number.isNaN(cantidad) || Number.isNaN(uph) || Number.isNaN(horaInicio)){
    await modalAlerta('Dato obligatorio', 'Completa línea, OP, cantidad, UPH y hora de inicio.');
    return;
  }
  if (buscarProgramacion(linea, op)){
    await modalError('OP duplicada', `Ya existe la OP ${op} para la línea ${linea}.`);
    return;
  }
 state.programacion.push({
  turno: turnoDe(horaInicio),
  linea,
  op,
  codigo: '',
  producto,
  uph,
  horaInicio,
  duracion,
  cantidad,

 cerrada: false,

fechaInicioReal: null,

fechaCierre: null,

cerradaPor: null
});
  guardarProgramacion();
  e.target.reset();
  document.getElementById('pDuracion').value = 8;
  renderProgramacion();
  actualizarOpOptions();
  await modalExito('OP agregada', `Se agregó la OP ${op} a la línea ${linea}.`);
}

/* ---------------- Reloj y renderTodo() ---------------- */
function actualizarReloj(){
  const now = new Date();
  document.getElementById('clockTime').textContent = horaTexto(now);
  document.getElementById('clockDate').textContent = now.toLocaleDateString('es-CO', {weekday:'long', day:'2-digit', month:'long'});
}
function renderHistorialCortes(){

  const tbody =
    document.querySelector(
      '#tablaCortes tbody'
    );

  if (!tbody){
    return;
  }

  if (
    !state.cortesTurno.length
  ){

    tbody.innerHTML = `
      <tr>

        <td colspan="8">

          <div class="empty-state">

            <b>
              Sin cortes registrados
            </b>

            Ejecute un
            CORTE DEL TURNO
            para generar registros.

          </div>

        </td>

      </tr>
    `;

    return;
  }

  const cortes =
    state.cortesTurno
      .slice()
      .reverse();

  tbody.innerHTML = cortes.map(
    function(corte){

      return `
        <tr>

          <td>
            ${corte.id}
          </td>

          <td>
            ${fechaTexto(corte.fecha)}
          </td>

          <td>
            ${corte.hora}
          </td>

          <td>
            ${corte.turno}
          </td>

          <td class="num">
            ${fmtInt(
              corte.totalProgramado
            )}
          </td>

          <td class="num">
            ${fmtInt(
              corte.totalReal
            )}
          </td>

          <td class="num">
            ${fmtPct0(
              corte.cumplimientoGlobal
            )}
          </td>
<td>

  <button
    class="btn btn-sm btn-ghost"
    data-corte="${corte.id}"
  >
    👁 VER
  </button>

  <button
    class="btn btn-sm btn-ghost"
    data-del-corte="${corte.id}"
    style="
      color:#d32f2f;
      margin-left:6px;
    "
  >
    🗑
  </button>

</td>

        </tr>
      `;

    }
  ).join('');
tbody
  .querySelectorAll(
    '[data-corte]'
  )

  .forEach(function(btn){

    btn.addEventListener(
      'click',
      function(){

        const id =
          btn.getAttribute(
            'data-corte'
          );

        const corte =
          state.cortesTurno.find(
            x => x.id === id
          );

       mostrarDetalleCorte(
  corte
);


      }
    );

  });

/* --- INICIO EVENTO CANASTITA (ELIMINAR CORTE) --- */
tbody
  .querySelectorAll(
    '[data-del-corte]'
  )
  .forEach(function(btn){
    btn.addEventListener('click', async function(){
      
      // 1. Obtener el ID del corte a eliminar (Ej: CORTE-0005)
      const id = btn.getAttribute('data-del-corte');

      // 2. Pedir confirmación al usuario
      const ok = await modalConfirmar(
        'Eliminar Corte',
        `¿Estás seguro de que deseas eliminar el registro de ${id}? Esta acción no se puede deshacer.`
      );

      // Si el usuario cancela, detenemos la acción
      if (!ok) return;

      // 3. Buscar la posición del corte en la memoria
      const index = state.cortesTurno.findIndex(x => x.id === id);
      
      if (index !== -1) {
        // 4. Eliminarlo de la memoria (state)
        state.cortesTurno.splice(index, 1);
        
        // 5. Guardar permanentemente la base de datos actualizada
        await guardarCortesTurno();
        
        // 6. Volver a dibujar la tabla
        renderHistorialCortes();
        
        // 7. Mostrar mensaje de éxito
        await modalExito('Corte eliminado', `El ${id} ha sido borrado del historial.`);
      }

    });
  });
}
/* --- FIN EVENTO CANASTITA --- */
/* --- INICIO VISTA MEJORADA: REPORTE TIPO EXCEL + FILTRO LÍNEAS ACTIVAS --- */
async function mostrarDetalleCorte(corte) {
  // 1. Extraer la hora corta de forma segura
  const horaCorta = corte.hora ? corte.hora.substring(0, 5) : '--:--';
  
  // 2. FILTRO: Dejar únicamente las líneas activas (con programa o producción real)
  const lineasActivas = corte.detalle.filter(item => item.programado > 0 || item.real > 0);
  
  // 3. Construir la estructura de la tabla (Añadido scroll interno y anulación del min-width)
  let tablaHTML = `
    <div style="display:flex; justify-content:space-between; margin-bottom: 12px; font-size: 13px; color: var(--ink-soft); flex-wrap: wrap; gap: 8px;">
      <span><b>Turno:</b> ${corte.turno}</span>
      <span><b>Fecha:</b> ${fechaTexto(corte.fecha)}</span>
      <span><b>Hora:</b> ${corte.hora}</span>
    </div>
    
    <div class="table-scroll" style="border: 1px solid var(--border); border-radius: var(--radius-sm); max-height: 50vh; overflow-y: auto;">
      <table class="data-table" style="width: 100%; min-width: auto; text-align: right; margin: 0; font-size: 12px;">
        <thead style="background: var(--surface-2); position: sticky; top: 0; z-index: 2; box-shadow: 0 2px 4px rgba(0,0,0,0.04);">
          <tr>
            <th style="text-align: left; padding-right: 4px;">LÍNEA</th>
            <th style="text-align: right; padding-left: 4px;">PROG.</th>
            <th style="text-align: right;">UPH</th>
            <th style="text-align: right;">REAL A LAS ${horaCorta}</th>
            <th style="text-align: right;">CUMP.</th>
          </tr>
        </thead>
        <tbody>
  `;

  // 4. Llenar la tabla SOLO con las líneas activas
  if (lineasActivas.length > 0) {
    lineasActivas.forEach(item => {
      const colorCumplimiento = item.cumplimiento >= 0.95 ? 'var(--st-entiempo)' : 'var(--st-atrasado)';
      tablaHTML += `
          <tr>
            <td style="text-align: left; font-weight: 700; color: var(--ink);">${item.linea}</td>
            <td>${fmtInt(item.programado)}</td>
            <td>${fmtInt(item.uph)}</td>
            <td>${fmtInt(item.real)}</td>
            <td style="font-weight: 700; color: ${colorCumplimiento};">${fmtPct0(item.cumplimiento)}</td>
          </tr>
      `;
    });
  } else {
    tablaHTML += `<tr><td colspan="5" style="text-align: center; color: var(--muted); padding: 20px;">No hay líneas activas en este turno.</td></tr>`;
  }

  // 5. Agregar la fila final de TOTALES (Fija al fondo con position: sticky)
  tablaHTML += `
        </tbody>
        <tfoot style="background: var(--purple-50); position: sticky; bottom: 0; z-index: 2; box-shadow: 0 -2px 6px rgba(0,0,0,0.06);">
          <tr>
            <td style="text-align: left; font-weight: 700; color: var(--ink); padding: 10px 12px;">TOTAL</td>
            <td style="font-weight: 700; padding: 10px 12px;">${fmtInt(corte.totalProgramado)}</td>
            <td style="padding: 10px 12px;">-</td>
            <td style="font-weight: 700; padding: 10px 12px;">${fmtInt(corte.totalReal)}</td>
            <td style="font-weight: 800; font-size: 13.5px; color: var(--ink); padding: 10px 12px;">${fmtPct0(corte.cumplimientoGlobal)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  `;

  // 6. Expandir el Modal (se respeta el máximo de la pantalla nativamente)
  const modalBox = document.getElementById('modalBox');
  const widthOriginal = modalBox.style.maxWidth;
  modalBox.style.maxWidth = '760px'; 
  modalBox.style.width = '95%'; // Se adapta si la pantalla es muy pequeña

  // 7. Lanzar el modal
  const promesaModal = mostrarModal({
    icon: 'info',
    title: 'Reporte de Producción: ' + corte.id,
    message: '', 
    buttons: [{ label: 'Cerrar reporte', value: true, primary: true }]
  });

  // 8. Inyectar la tabla dinámica
  document.getElementById('modalMsg').innerHTML = tablaHTML;

  // 9. Restaurar tamaño original al cerrar
  await promesaModal;
  modalBox.style.maxWidth = widthOriginal;
  modalBox.style.width = '100%';
  document.getElementById('modalMsg').innerHTML = ''; 
}
/* --- FIN VISTA MEJORADA --- */

function renderTodo(){
  renderDashboard();
  actualizarOpOptions();
  actualizarReadout();
  renderHistorico();
  renderProgramacion();
renderHistorialCortes();
}
function calcularHoraFinTexto(horaInicioStr, minutosSumar) {
  if (!horaInicioStr || !horaInicioStr.includes(':')) return 'Sin programar';
  const [h, m] = horaInicioStr.split(':').map(Number);
  const totalMin = (h * 60 + m + minutosSumar) % (24 * 60);
  return `${horaInicioStr} → ${String(Math.floor(totalMin / 60)).padStart(2, '0')}:${String(totalMin % 60).padStart(2, '0')}`;
}

function renderHorariosAlim() {
  const tbody = document.getElementById('tbodyHorariosAlim');
  if (!tbody) return;
  const filas = [
    { id: 'lv_t1', jornada: 'Lunes a Viernes', turno: 'Turno 1' }, { id: 'lv_t2', jornada: 'Lunes a Viernes', turno: 'Turno 2' }, { id: 'lv_t3', jornada: 'Domingo a Viernes', turno: 'Turno 3' }, 
    { id: 's_t1',  jornada: 'Sábados', turno: 'Turno 1' }, { id: 's_t2',  jornada: 'Sábados', turno: 'Turno 2' }, { id: 's_t3',  jornada: 'Sábados', turno: 'Turno 3' },
    { id: 'd_t1',  jornada: 'Domingos', turno: 'Turno 1' }, { id: 'd_t2',  jornada: 'Domingos', turno: 'Turno 2' }
  ];
  const ESTILO_NEON = 'color: #E11D48; font-weight: 700; text-shadow: 0 0 8px rgba(225, 29, 72, 0.35);';
  const ESTILO_NORMAL = 'color: #D97706; font-weight: 600;';

  tbody.innerHTML = filas.map(f => {
    const valG1 = state.horariosAlim[`${f.id}_g1`] || '';
    const valG2 = state.horariosAlim[`${f.id}_g2`] || '';
    const valPausa = state.horariosAlim[`${f.id}_pausa`] || '';
    const turnoInactivo = !valG1 && !valG2 && !valPausa;
    const btnStyle = turnoInactivo ? 'color: #E11D48; border-color: #E11D48; background: rgba(225, 29, 72, 0.06); font-weight: 700;' : 'color: var(--muted); border-color: var(--border);';

    return `<tr style="${turnoInactivo ? 'background: rgba(225, 29, 72, 0.04);' : ''}">
      <td class="strong">${f.jornada}</td><td>${f.turno}</td>
      <td><div style="display:flex; align-items:center; gap:8px;"><input type="time" id="alim_${f.id}_g1" value="${valG1}" data-min="50" data-label="⚠️ FALTA G1" data-badge="badge_${f.id}_g1" style="padding:6px; border-radius:4px;"><span id="badge_${f.id}_g1" style="font-size:11px; ${!valG1 ? ESTILO_NEON : ESTILO_NORMAL}">${!valG1 ? '⚠️ FALTA G1' : calcularHoraFinTexto(valG1, 50)}</span></div></td>
      <td><div style="display:flex; align-items:center; gap:8px;"><input type="time" id="alim_${f.id}_g2" value="${valG2}" data-min="50" data-label="⚠️ FALTA G2" data-badge="badge_${f.id}_g2" style="padding:6px; border-radius:4px;"><span id="badge_${f.id}_g2" style="font-size:11px; ${!valG2 ? ESTILO_NEON : ESTILO_NORMAL}">${!valG2 ? '⚠️ FALTA G2' : calcularHoraFinTexto(valG2, 50)}</span></div></td>
      <td><div style="display:flex; align-items:center; gap:8px;"><input type="time" id="alim_${f.id}_pausa" value="${valPausa}" data-min="10" data-label="⚠️ FALTA PAUSA" data-badge="badge_${f.id}_pausa" style="padding:6px; border-radius:4px;"><span id="badge_${f.id}_pausa" style="font-size:11px; ${!valPausa ? ESTILO_NEON : ESTILO_NORMAL}">${!valPausa ? '⚠️ FALTA PAUSA' : calcularHoraFinTexto(valPausa, 10)}</span></div></td>
      <td><button type="button" class="btn btn-ghost btn-sm" onclick="marcarTurnoSinOperacion('${f.id}', this)" style="${btnStyle}">∅ Sin Operación</button></td>
    </tr>`;
  }).join('');

  tbody.querySelectorAll('input[type="time"]').forEach(inp => {
    inp.addEventListener('input', () => {
      const badge = document.getElementById(inp.dataset.badge);
      const tr = inp.closest('tr');
      const btn = tr.querySelector('button');
      if (badge) {
        const minutos = Number(inp.dataset.min);
        if (inp.value) {
          badge.style.cssText = `font-size:11px; ${ESTILO_NORMAL}`;
          badge.textContent = calcularHoraFinTexto(inp.value, minutos);
        } else {
          badge.style.cssText = `font-size:11px; ${ESTILO_NEON}`;
          badge.textContent = inp.dataset.label;
        }
      }
      const g1 = tr.querySelector('[id$="_g1"]').value;
      const g2 = tr.querySelector('[id$="_g2"]').value;
      const p = tr.querySelector('[id$="_pausa"]').value;
      if (g1 || g2 || p) {
        btn.style.cssText = 'color: var(--muted); border-color: var(--border);';
        tr.style.background = 'transparent';
      }
    });
  });
}

window.marcarTurnoSinOperacion = function(idTurno) {
  ['g1', 'g2', 'pausa'].forEach(suf => {
    const el = document.getElementById(`alim_${idTurno}_${suf}`);
    if (el) el.value = '';
    state.horariosAlim[`${idTurno}_${suf}`] = '';
  });
  renderHorariosAlim();
  modalAlerta('Turno sin operación', `Se ha marcado el ${idTurno.toUpperCase()} como inactivo. Haz clic en "Guardar Horarios" para aplicar.`);
};

document.getElementById('btnGuardarAlimentacion')?.addEventListener('click', async () => {
   const clave = prompt('Ingrese clave analista:');
   if (clave !== ANALISTA_PIN) { await modalError('Acceso denegado', 'Clave incorrecta.'); return; }
   // Capturar los valores de los inputs
   document.querySelectorAll('input[type="time"][id^="alim_"]').forEach(inp => {
       state.horariosAlim[inp.id.replace('alim_', '')] = inp.value;
   });
   // Guardar en el almacenamiento local
   await guardarHorariosAlim();
   // Actualizar la interfaz de manera inmediata en caliente
   renderHorariosAlim(); 
   renderTodo();
   await modalExito('Guardado', 'Tiempos de alimentación y pausa guardados.');
});


