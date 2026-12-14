/* ==================================================================
   app.js — Orquestación MQ_APP (Motor de Parseo TSV Integrado y Lector Excel)
   ================================================================== */
function concederAcceso(rol) {
  if (rol === 'auxiliar') {
    document.body.classList.add('rol-auxiliar');
    document.querySelectorAll('#mainNav button').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.querySelector('button[data-view="control"]').classList.add('active');
    document.getElementById('view-control').classList.add('active');
  } else {
    document.body.classList.remove('rol-auxiliar');
  }
  document.getElementById('loginOverlay').style.display = 'none';
}
const sesionGuardada = localStorage.getItem('mq_sesion_rol');
if (sesionGuardada) concederAcceso(sesionGuardada);

document.getElementById('formLogin').addEventListener('submit', async function(e) {
  e.preventDefault();
  const password = document.getElementById('loginPassword').value;
  const rolSeleccionado = document.querySelector('input[name="rol"]:checked').value;
  
  // Ahora el sistema lee directamente desde la variable configurada en config.json
  if (rolSeleccionado === 'auxiliar' && password !== AUXILIAR_PIN) { 
    await modalError('Denegado', 'Clave de AUXILIAR incorrecta.'); 
    return; 
  }
  if (rolSeleccionado === 'programador' && password !== ANALISTA_PIN) { 
    await modalError('Denegado', 'Clave de PROGRAMADOR incorrecta.'); 
    return; 
  }
  
  localStorage.setItem('mq_sesion_rol', rolSeleccionado);
  concederAcceso(rolSeleccionado);
  document.getElementById('loginPassword').value = ''; 
});

const btnSalir = document.getElementById('btnSalir');
if (btnSalir) {
  btnSalir.addEventListener('click', async () => {
    const ok = await modalConfirmar('Cerrar sesión', '¿Deseas salir del sistema?');
    if (ok) { localStorage.removeItem('mq_sesion_rol'); window.location.reload(); }
  });
}

document.getElementById('mainNav').addEventListener('click', (e)=>{
  const btn = e.target.closest('button[data-view]');
  if (!btn) return;
  document.querySelectorAll('#mainNav button').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  document.getElementById('view-'+btn.dataset.view).classList.add('active');
  if (btn.dataset.view === 'dashboard') renderChartHoras(computeDashboard().horas);
});

function ocultarCajaOpDividida() {
  const cont = document.getElementById('contenedorOpDividida');
  const inp = document.getElementById('fOPDividida');
  if (cont) cont.style.display = 'none';
  if (inp) inp.value = '';
}

document.getElementById('fLinea').addEventListener('change', function() {
  ocultarCajaOpDividida();
  poblarOpsDeLinea(this.value);
  actualizarReadout();
  if (typeof recalcularUnidadesCajas === 'function') {
    recalcularUnidadesCajas();
  }
});

async function confirmarYDividirOp(lineaDestino, opBuscada) {
  const selectOp = document.getElementById('fOP');
  const valorPrevio = selectOp ? (selectOp.dataset.ultimaValida || '') : '';

  if (!lineaDestino) {
    await modalAlerta('Seleccione una línea', 'Primero debes elegir la línea donde vas a trabajar.');
    return false;
  }
  if (!opBuscada) {
    await modalAlerta('Dato obligatorio', 'Escribe o selecciona la OP que deseas dividir.');
    return false;
  }

  // 1. Verificar si ya existe en la línea destino
  const existenteMismaLinea = buscarProgramacion(lineaDestino, opBuscada);
  if (existenteMismaLinea) {
    if (existenteMismaLinea.cerrada === true) {
      await modalAlerta(
        'OP cerrada en esta línea',
        `La OP ${opBuscada} ya existe en ${lineaDestino}, pero figura CERRADA.\nSolicita al programador reabrirla si necesitas continuar.`
      );
      if (selectOp) selectOp.value = valorPrevio;
      actualizarReadout();
      return false;
    }
    ocultarCajaOpDividida();
    poblarOpsDeLinea(lineaDestino, opBuscada);
    actualizarReadout();
    return true;
  }

  // 2. Buscar la OP en las demás líneas
  const progOrigen = state.programacion.find(
    p => String(p.op).trim() === opBuscada && p.cerrada !== true
  ) || state.programacion.find(p => String(p.op).trim() === opBuscada);

  if (!progOrigen) {
    await modalError('OP no encontrada', `La OP ${opBuscada} no existe en la Programación actual.`);
    if (selectOp) selectOp.value = valorPrevio;
    actualizarReadout();
    return false;
  }

  // 3. Confirmación explícita de división de OP
  const confirmar = await mostrarModal({
    icon: 'warning',
    title: 'Confirmar división de OP',
    message:
      `Verifica que esta sea la OP que deseas trabajar dividida:\n\n` +
      `• OP: ${opBuscada}\n` +
      `• Producto: ${progOrigen.producto || 'Sin descripción'}\n` +
      `• Cantidad plan: ${fmtInt(progOrigen.cantidad)} u. · UPH: ${fmtInt(progOrigen.uph)}\n` +
      `• Línea asignada: ${progOrigen.linea}\n` +
      `• Nueva línea en paralelo: ${lineaDestino}\n\n` +
      `¿Confirmas que deseas dividir la OP ${opBuscada} en ${lineaDestino}?`,
    buttons: [
      { label: 'Cancelar', value: false, primary: false },
      { label: 'Sí, dividir OP', value: true, primary: true }
    ]
  });

  if (!confirmar) {
    ocultarCajaOpDividida();
    if (selectOp) selectOp.value = valorPrevio;
    actualizarReadout();
    return false;
  }

  // 4. Crear copia independiente para la línea destino
  state.programacion.push({
    ...progOrigen,
    linea: lineaDestino,
    iniciada: false,
    cerrada: false,
    fechaCierre: null,
    cerradaPor: null,
    cajaInicial: 1,
    esDividida: true,
    lineaOrigen: progOrigen.linea
  });

  await guardarProgramacion();
  ocultarCajaOpDividida();
  renderProgramacion();
  poblarOpsDeLinea(lineaDestino, opBuscada);
  actualizarReadout();
  renderDashboard();

  await modalExito(
    `OP dividida en ${lineaDestino}`,
    `La OP ${opBuscada} quedó confirmada y habilitada en ${lineaDestino}.\nPresiona "▶ INICIAR OP" e indica el número de caja (rótulo) con el que inicia esta línea.`
  );
  return true;
}

document.getElementById('fOP').addEventListener('change', async function(){
  const cont = document.getElementById('contenedorOpDividida');
  const inp = document.getElementById('fOPDividida');
  const ayudaOp = document.getElementById('ayudaOP');
  const lineaActual = document.getElementById('fLinea').value;

  if (this.value === '__OTRA_OP__') {
    if (cont) cont.style.display = 'flex';
    if (inp) { inp.value = ''; inp.focus(); }
    if (ayudaOp) ayudaOp.textContent = 'Escribe el número de la OP de otra línea y presiona "Cargar".';
    actualizarReadout();
    return;
  }

  if (this.value.startsWith('DIV::')) {
    const opDividir = this.value.replace('DIV::', '').trim();
    await confirmarYDividirOp(lineaActual, opDividir);
    return;
  }

  ocultarCajaOpDividida();
  this.dataset.ultimaValida = this.value;
  if (ayudaOp && this.value) {
    ayudaOp.textContent = `OP seleccionada: ${this.value.trim()}`;
  }
  actualizarReadout();
  if (typeof recalcularUnidadesCajas === 'function') {
    recalcularUnidadesCajas();
  }
});

async function cargarOpDeOtraLinea() {
  const lineaDestino = document.getElementById('fLinea').value;
  const opBuscada = (document.getElementById('fOPDividida')?.value || '').trim();
  await confirmarYDividirOp(lineaDestino, opBuscada);
}

document.getElementById('btnCargarOpDividida')?.addEventListener('click', cargarOpDeOtraLinea);
document.getElementById('fOPDividida')?.addEventListener('keydown', function(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    cargarOpDeOtraLinea();
  }
});
document.getElementById('formControl').addEventListener('submit', manejarSubmitControl);
document.getElementById('btnCerrarOpActual').addEventListener('click', cerrarOpActual);

document.getElementById('btnIniciarOp').addEventListener('click', async function(){
  const linea = document.getElementById('fLinea').value;
  const op = document.getElementById('fOP').value.trim();

  if (!linea || !op){
    await modalAlerta('Seleccione una OP', 'Debe seleccionar una línea y una OP antes de iniciar.');
    return;
  }

  const prog = buscarProgramacion(linea, op);
  if (!prog){ await modalError('OP no encontrada', 'No se encontró la OP seleccionada.'); return; }
  if (prog.cerrada === true){ await modalError('OP cerrada', 'La OP está cerrada.'); return; }
  if (prog.iniciada === true){ await modalAlerta('OP ya iniciada', 'La OP ya se encuentra en producción.'); return; }

  const opActivaEnLinea = state.programacion.find(
    p => p.linea.trim().toUpperCase() === linea.trim().toUpperCase() && p.iniciada === true && p.cerrada !== true && p.op !== prog.op
  );

  if (opActivaEnLinea) {
    await modalError('Línea ocupada', `No puedes iniciar esta orden. La OP ${opActivaEnLinea.op} está activa.\n\nDebes presionar "🔒 CERRAR OP ACTUAL" antes de iniciar una nueva.`);
    return;
  }

// 1. PREGUNTAR UNIDADES POR CAJA (pre-llena si esta u otra línea ya inició esta misma OP)
  const otraConUnd = state.programacion.find(p => String(p.op).trim() === op && Number(p.undPorCaja) > 0);
  const sugerenciaUnd = prog.undPorCaja > 0
    ? String(prog.undPorCaja)
    : (otraConUnd ? String(otraConUnd.undPorCaja) : '');
  const undPorCajaStr = prompt(`INICIO DE OP ${op} (${linea})\n\n¿Cuántas unidades vienen embaladas por caja en esta OP?`, sugerenciaUnd);
  if (undPorCajaStr === null) return;
  const undPorCaja = Number(undPorCajaStr);
  if (isNaN(undPorCaja) || undPorCaja <= 0) {
    await modalError('Dato inválido', 'Debe ingresar un número válido mayor a 0 para las unidades por caja.');
    return;
  }

  // 2. PREGUNTAR EN QUÉ NÚMERO DE CAJA (RÓTULO) ARRANCA ESTA LÍNEA
  const cajaInicialStr = prompt(
    `RÓTULO INICIAL · ${linea} (OP ${op})\n\n¿Con qué número de caja inicia esta línea?\n• Deja 1 si arranca desde la caja 1.\n• Digita 50 (o el número asignado) si es orden dividida.`,
    '1'
  );
  if (cajaInicialStr === null) return;
  const cajaInicial = parseInt(cajaInicialStr, 10);
  if (isNaN(cajaInicial) || cajaInicial < 1) {
    await modalError('Dato inválido', 'El número de caja inicial debe ser un número entero mayor o igual a 1.');
    return;
  }

  const ultimaCajaBase = cajaInicial - 1;

  prog.undPorCaja = undPorCaja;
  prog.cajaInicial = cajaInicial;
  prog.iniciada = true;
  state.historialOps.push({ linea: prog.linea, op: prog.op, uph: prog.uph, inicioReal: new Date().toISOString(), finReal: null });

  await guardarProgramacion();
  await guardarHistorialOps();
  guardarUltimaCaja(linea, op, ultimaCajaBase);
  poblarOpsDeLinea(linea, prog.op);
  renderTodo();
  await modalExito(
    'OP iniciada',
    `La OP ${prog.op} inició en ${linea}.\n• Unidades por caja: ${undPorCaja}\n• Rótulo inicial: Caja #${cajaInicial} (Última caja base: CJ ${ultimaCajaBase})`
  );
});

document.getElementById('formProgramacion').addEventListener('submit', manejarSubmitProgramacion);
document.getElementById('buscarHistorico').addEventListener('input', renderHistorico);
document.getElementById('btnExportarHistorico').addEventListener('click', exportarHistoricoXLSX);
document.getElementById('btnResetDemo').addEventListener('click', confirmarResetDemo);

document.getElementById('btnCorteTurno').addEventListener('click', function(){ document.getElementById('corteOverlay').classList.add('show'); });
document.getElementById('btnCerrarCorte').addEventListener('click', function(){ document.getElementById('corteOverlay').classList.remove('show'); });

document.getElementById('btnCalcularCorte').addEventListener('click', async function(){
  const resultadoCorte = calcularCorteTurno();

  let ultimoNumero = 0;
  if (state.cortesTurno.length > 0) {
    const ultimoCorte = state.cortesTurno[state.cortesTurno.length - 1];
    const partesId = ultimoCorte.id.split('-');
    if (partesId.length === 2) ultimoNumero = parseInt(partesId[1], 10) || 0;
  }
  const idFormateado = 'CORTE-' + String(ultimoNumero + 1).padStart(4, '0');
  const fechaCorrecta = fechaISO(new Date());

  const nuevoCorte = { id: idFormateado, fecha: fechaCorrecta, hora: horaTexto(new Date()), ...resultadoCorte };
  state.cortesTurno.push(nuevoCorte);
  await guardarCortesTurno();

  document.getElementById('corteOverlay').classList.remove('show');
  renderHistorialCortes();
  mostrarDetalleCorte(nuevoCorte);
});

document.getElementById('modalOverlay').addEventListener('click', (e)=>{
  if (e.target.id === 'modalOverlay'){ cerrarModal(); if (_modalResolve) _modalResolve(false); }
});

document.getElementById('corteOverlay').addEventListener('click', function(e){
  if (e.target.id === 'corteOverlay') document.getElementById('corteOverlay').classList.remove('show');
});

window.addEventListener('resize', ()=>{
  clearTimeout(window._spResizeT);
  window._spResizeT = setTimeout(()=>{ if(document.getElementById('view-dashboard').classList.contains('active')) renderChartHoras(computeDashboard().horas); }, 150);
});

/* ---------------- Carga de Programación desde Archivo Excel (Drag & Drop) ---------------- */
let _importParsed = null;
let archivoExcelSeleccionado = null;

function parseNumero(raw){
  if (raw === null || raw === undefined) return NaN;
  let texto = String(raw).trim().replace(/\s/g, '');
  if (texto === '') return NaN;
  if (texto.includes(',') && texto.includes('.')){
    const ultimaComa = texto.lastIndexOf(',');
    const ultimoPunto = texto.lastIndexOf('.');
    if (ultimaComa > ultimoPunto) texto = texto.replace(/\./g, '').replace(',', '.');
    else texto = texto.replace(/,/g, '');
  } else if (texto.includes(',')){
    const partes = texto.split(',');
    if (partes.length > 2 || partes[partes.length - 1].length === 3) texto = texto.replace(/,/g, '');
    else texto = texto.replace(',', '.');
  } else if ((texto.match(/\./g) || []).length > 1){
    texto = texto.replace(/\./g, '');
  }
  const numero = Number(texto);
  return Number.isFinite(numero) ? numero : NaN;
}

function parseHoraCampo(raw){
  if (raw == null || raw === '') return NaN;
  if (typeof raw === 'number') { return raw > 0 && raw < 1 ? raw * 24 : raw; }
  const s = String(raw).trim();
  if (s.includes(':')){
    const partes = s.split(':').map(Number);
    return (partes[0]||0) + (partes[1]||0)/60 + (partes[2]||0)/3600;
  }
  const n = parseNumero(s);
  if (Number.isNaN(n)) return NaN;
  return (n > 0 && n < 1) ? n * 24 : n; 
}

function normalizarLinea(raw){
  let s = String(raw||'').trim().toUpperCase().replace(/\r\n|\r|\n/g, ' ').replace(/\(.*?\)/g, '').trim();
  s = s.replace(/\s+/g, ' ').replace('LÍNEA', 'LINEA'); 
  const compacta = s.replace(/\s+/g,'');
  const encontrada = LINEAS.find(l => l.replace(/\s+/g,'').replace('LÍNEA', 'LINEA') === compacta);
  return encontrada || s;
}

function parseMasterExcel(filas){
  const resultado = [];
  const lineasDesconocidas = new Set();
  let totalUnidadesTeoricas = 0;
  let sumaManualAlternativa = 0;

  // 1. BÚSQUEDA RÁPIDA DEL TOTAL (Escanea todo el archivo sin frenarse)
  for (let i = 0; i < filas.length; i++) {
    const cols = filas[i];
    if (!cols || !Array.isArray(cols)) continue;
    
    const indiceEtiqueta = cols.findIndex(c => {
      const texto = String(c || '').toUpperCase().replace(/\s+/g, ' ');
      return texto.includes('UNI. PROG') || texto.includes('TOTAL UNI');
    });
    
    if (indiceEtiqueta !== -1) {
      for (let j = indiceEtiqueta + 1; j < cols.length; j++) {
        const valor = parseNumero(cols[j]);
        if (Number.isFinite(valor) && valor > 0) { 
          totalUnidadesTeoricas = valor; 
          break; 
        }
      }
    }
    // Si ya encontró el total, deja de buscar para ahorrar memoria
    if (totalUnidadesTeoricas > 0) break; 
  }

  // 2. PROCESAR ÓRDENES DE PRODUCCIÓN (Con freno de seguridad para evitar colapsos)
  let vaciasSeguidas = 0;
  for (let i = 0; i < filas.length; i++) {
    const cols = filas[i];
    if (!cols || !Array.isArray(cols) || cols.length < 5) continue;
    
    const lineaRaw = String(cols[0] || '').trim(); // Columna A
    const turno    = String(cols[1] || '').trim(); // Columna B
    const op       = String(cols[4] || '').trim(); // Columna E
    
    if (!turno || !lineaRaw || !op || op.toUpperCase() === 'OP' || op.toUpperCase().includes('TOTAL')) {
      vaciasSeguidas++;
      if (vaciasSeguidas > 250) break; // Tolerancia de 250 filas vacías seguidas
      continue;
    }
    vaciasSeguidas = 0;

    const uph = parseNumero(cols[12]); // Columna M
    if (!Number.isFinite(uph) || uph <= 0) continue;

    const linea_norm = normalizarLinea(lineaRaw);
    if (!LINEAS.includes(linea_norm)) lineasDesconocidas.add(lineaRaw);

    const hInicio = parseHoraCampo(cols[14]); // Columna O
    const hFin    = parseHoraCampo(cols[15]); // Columna P
    
    let duracion = null;
    if (Number.isFinite(hInicio) && Number.isFinite(hFin)){
      duracion = hFin - hInicio;
      if (duracion < 0) duracion += 24;
    }
    if (duracion == null || !Number.isFinite(duracion) || duracion <= 0) duracion = 8;

    const saldo = parseNumero(cols[10]); // Columna K
    const planParcial = duracion * uph;
    sumaManualAlternativa += (Number.isFinite(saldo) && saldo > 0) ? Math.min(saldo, planParcial) : planParcial;

    resultado.push({
      turno: turno.toUpperCase(), linea: linea_norm, op,
      codigo: String(cols[5] || '').trim(), producto: String(cols[6] || '').trim(), uph,
      horaInicio: Number.isFinite(hInicio) ? hInicio : 0, duracion,
      cantidad: Number.isFinite(saldo) ? saldo : 0,
    });
  }

  // Si por algún motivo borran el cuadro del total, el sistema usa la sumatoria matemática
  if (totalUnidadesTeoricas === 0) {
    totalUnidadesTeoricas = Math.round(sumaManualAlternativa);
  }

  return { filas: resultado, lineasDesconocidas: Array.from(lineasDesconocidas), totalUnidadesTeoricas };
}

/* Manejo del Drag & Drop */
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('importFileInput');
const btnAnalizar = document.getElementById('importPasteAnalizar');
const preview = document.getElementById('importPreview');

function abrirImportModal(){
  document.getElementById('importStepPin').style.display = '';
  document.getElementById('importStepPaste').style.display = 'none';
  document.getElementById('importStepConfirm').style.display = 'none';
  document.getElementById('importPinInput').value = '';
  document.getElementById('importPinError').textContent = '';
  document.getElementById('importOverlay').classList.add('show');
  archivoExcelSeleccionado = null;
  _excelDataRows = null;
  if(fileInput) fileInput.value = '';
  if(btnAnalizar) btnAnalizar.disabled = true;
  if(preview) preview.innerHTML = '';
  setTimeout(()=>document.getElementById('importPinInput').focus(), 50);
}
function cerrarImportModal(){ document.getElementById('importOverlay').classList.remove('show'); }

document.getElementById('btnCargarPrograma').addEventListener('click', abrirImportModal);
document.getElementById('importPinCancel').addEventListener('click', cerrarImportModal);
document.getElementById('importPasteCancel').addEventListener('click', cerrarImportModal);
document.getElementById('importOverlay').addEventListener('click', (e)=>{ if (e.target.id === 'importOverlay') cerrarImportModal(); });

document.getElementById('importPinSubmit').addEventListener('click', ()=>{
  const val = document.getElementById('importPinInput').value;
  if (val !== ANALISTA_PIN){ document.getElementById('importPinError').textContent = 'Clave incorrecta.'; return; }
  document.getElementById('importStepPin').style.display = 'none';
  document.getElementById('importStepPaste').style.display = '';
});
document.getElementById('importPinInput').addEventListener('keydown', (e)=>{
  if (e.key === 'Enter'){ e.preventDefault(); document.getElementById('importPinSubmit').click(); }
});

// Eventos DropZone
if(dropZone){
  dropZone.addEventListener('click', () => fileInput.click());
  dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.style.borderColor = 'var(--purple-600)'; dropZone.style.background = 'var(--purple-50)'; });
  dropZone.addEventListener('dragleave', (e) => { e.preventDefault(); dropZone.style.borderColor = 'var(--purple-400)'; dropZone.style.background = 'var(--surface-2)'; });
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.style.borderColor = 'var(--purple-400)'; dropZone.style.background = 'var(--surface-2)';
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) manejarArchivoExcel(e.dataTransfer.files[0]);
  });
  fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files.length > 0) manejarArchivoExcel(e.target.files[0]);
  });
}

let _excelDataRows = null;

function manejarArchivoExcel(file) {
  const validos = ['.xlsx', '.xls', '.xlsb'];
  const extension = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
  if (!validos.includes(extension)) {
    preview.innerHTML = '<span style="color:var(--st-atrasado); font-weight:600;">Formato no válido. Usa un archivo Excel (.xlsx, .xlsb).</span>';
    btnAnalizar.disabled = true; archivoExcelSeleccionado = null; _excelDataRows = null; return;
  }
  archivoExcelSeleccionado = file;
  _excelDataRows = null;
  btnAnalizar.disabled = true;
  preview.innerHTML = `<span style="color:var(--blue-500); font-weight:600;">⏳ Leyendo ${file.name} en segundo plano...</span>`;

  const reader = new FileReader();
  reader.onload = (e) => {
    const data = new Uint8Array(e.target.result);
    const workerCode = `
      importScripts('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
      self.onmessage = function(ev) {
        try {
          const workbook = XLSX.read(ev.data, {
            type: 'array', cellFormula: false, cellHTML: false, cellStyles: false, cellText: false, sheetRows: 6000
          });
          const sheetName = workbook.SheetNames.find(n => n.toLowerCase().includes('plantilla'));
          if (!sheetName) {
            self.postMessage({ status: 'no_sheet' });
            return;
          }
          const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: '', blankrows: false });
          self.postMessage({ status: 'ok', rows });
        } catch (err) {
          self.postMessage({ status: 'error', error: err.message });
        }
      };
    `;
    try {
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      const worker = new Worker(URL.createObjectURL(blob));
      worker.onmessage = function(msg) {
        if (msg.data.status === 'ok') {
          _excelDataRows = msg.data.rows;
          preview.innerHTML = `<span style="color:var(--st-entiempo); font-weight:700;">📄 ${file.name}</span><br>Archivo listo, haz clic en Analizar Archivo.`;
          btnAnalizar.disabled = false;
        } else if (msg.data.status === 'no_sheet') {
          preview.innerHTML = '<span style="color:var(--st-atrasado); font-weight:600;">No se encontró ninguna hoja llamada "plantilla" en el archivo.</span>';
        } else {
          preview.innerHTML = '<span style="color:var(--st-atrasado); font-weight:600;">Error al leer: ' + msg.data.error + '</span>';
        }
        worker.terminate();
      };
      worker.postMessage(data);
    } catch (err) {
      preview.innerHTML = '<span style="color:var(--st-atrasado); font-weight:600;">Error iniciando lectura en segundo plano.</span>';
    }
  };
  reader.readAsArrayBuffer(file);
}

document.getElementById('importPasteAnalizar').addEventListener('click', function(){
  if (!_excelDataRows || !_excelDataRows.length) return;
  try {
    const resultado = parseMasterExcel(_excelDataRows);
    state.totalUnidadesTeoricas = Number(resultado.totalUnidadesTeoricas || 0);
    guardarTotalTeorico();

    _importParsed = resultado.filas;
    if (!_importParsed.length){
      preview.innerHTML = '<span style="color:var(--st-atrasado); font-weight:600;">No se encontraron OPs válidas en la hoja "plantilla". Revisa las columnas.</span>';
      return;
    }

    const lineasSet = new Set(_importParsed.map(fila => fila.linea));
    let mensaje = `<b style="color:var(--purple-700); font-family:var(--font-display);">${_importParsed.length}</b> OP válidas de <b>${_excelDataRows.length}</b> filas escaneadas, en <b>${lineasSet.size}</b> línea(s).`;
    if (state.totalUnidadesTeoricas > 0) {
      mensaje += `<br><span style="color:var(--st-entiempo); font-weight:600;">Total del día detectado: ${fmtInt(state.totalUnidadesTeoricas)}</span>`;
    }
    if (resultado.lineasDesconocidas.length) {
      mensaje += `<br><span style="color:var(--st-enriesgo); font-weight:600;">Líneas no reconocidas: ${resultado.lineasDesconocidas.join(', ')}.</span>`;
    }

    preview.innerHTML = mensaje;
    document.getElementById('importConfirmMsg').textContent = `Esto reemplazará las ${state.programacion.length} OP actuales por las ${_importParsed.length} OP del Excel. ¿Confirmas la carga?`;
    document.getElementById('importStepPaste').style.display = 'none';
    document.getElementById('importStepConfirm').style.display = 'block';
  } catch(error) {
    preview.innerHTML = '<span style="color:var(--st-atrasado); font-weight:600;">Error al analizar: ' + String(error.message || error) + '</span>';
  }
});

document.getElementById('importConfirmBack').addEventListener('click', ()=>{
  document.getElementById('importStepConfirm').style.display = 'none';
  document.getElementById('importStepPaste').style.display = '';
});

document.getElementById('importConfirmOk').addEventListener('click', async function(){
  const boton = document.getElementById('importConfirmOk');
  try{
    if (!_importParsed || !_importParsed.length){ await modalError('Error', 'No hay programación analizada.'); return; }
    if (boton){ boton.disabled = true; boton.textContent = 'Guardando...'; }

    state.historialOps.forEach(t => { if (t.finReal === null) t.finReal = new Date().toISOString(); });
    await guardarHistorialOps();

    state.programacion = _importParsed.map(programa => {
      const opPrevia = state.programacion.find(p => p.linea === programa.linea && String(p.op) === String(programa.op));
      return { 
        ...programa,
        iniciada: opPrevia ? opPrevia.iniciada : false,
        cerrada: opPrevia ? opPrevia.cerrada : false,
        fechaCierre: opPrevia ? opPrevia.fechaCierre : null,
        cerradaPor: opPrevia ? opPrevia.cerradaPor : null
      };
    });

    await guardarProgramacion();
    renderProgramacion();
    actualizarOpOptions();
    actualizarReadout();
    renderDashboard();
    cerrarImportModal();
    await modalExito('Programación cargada', 'Se cargaron ' + state.programacion.length + ' OP desde el archivo Excel.');
  }catch(error){
    await modalError('No se pudo guardar', String(error.message || error));
  }finally{
    if (boton){ boton.disabled = false; boton.textContent = 'Sí, reemplazar'; }
  }
});

function exportarHistoricoXLSX(){
  if (!state.historico.length){ modalAlerta('Sin datos', 'Todavía no hay registros en el Histórico para exportar.'); return; }
  if (typeof XLSX === 'undefined'){ modalError('Excel no disponible', 'No se pudo cargar el motor de Excel. Verifica tu conexión e inténtalo de nuevo.'); return; }

  const registros = state.historico.slice().sort((a,b)=>a.ts.localeCompare(b.ts));
  const filas = registros.map(r=>({
    'Fecha': fechaTexto(r.fecha), 'Fecha Operativa': r.fechaOperativa ? fechaTexto(r.fechaOperativa) : '',
    'Hora': r.hora, 'Línea': r.linea, 'OP': r.op, 'Acumulado Real': Math.round(r.acumulado),
    'Usuario': r.usuario, 'Observación': r.observacion || '', 'Cantidad Hora': Math.round(r.cantidadHora),
    'Estado Hora': r.estadoHora || '', 'Plan Acumulado': Math.round(r.planAcumulado),
    'Diferencia': Math.round(r.diferencia), 'Cumplimiento': r.cumplimiento, 'Estado': r.estado,
  }));

  const ws = XLSX.utils.json_to_sheet(filas);
  const headers = Object.keys(filas[0]);
  const colCumplimiento = headers.indexOf('Cumplimiento');
  registros.forEach((r, i)=>{
    const addr = XLSX.utils.encode_cell({ r: i+1, c: colCumplimiento });
    if (ws[addr]) ws[addr].z = '0.0%';
  });
  ws['!cols'] = [ {wch:11}, {wch:13}, {wch:9}, {wch:12}, {wch:14}, {wch:14}, {wch:12}, {wch:26}, {wch:12}, {wch:16}, {wch:13}, {wch:11}, {wch:13}, {wch:12} ];
  ws['!autofilter'] = { ref: ws['!ref'] };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'PRODUCCION');
  XLSX.writeFile(wb, `historico_produccion_${fechaISO(new Date())}.xlsx`);
}

let pesoDatosAnterior = "";
async function verificarActualizaciones() {
  try {
    const histRaw = await storageGet(STORAGE_KEY_HIST) || "[]";
    const progRaw = await storageGet(STORAGE_KEY_PROG) || "[]";
    const opsRaw  = await storageGet(STORAGE_KEY_HISTORIAL_OPS) || "[]";
    const pesoActual = histRaw.length + "-" + progRaw.length + "-" + opsRaw.length;

    if (pesoDatosAnterior === "") { pesoDatosAnterior = pesoActual; return; }
    if (pesoActual !== pesoDatosAnterior) {
      console.log("Nuevos datos detectados en BD. Actualizando pantalla...");
      await inicializarEstado();
      pesoDatosAnterior = pesoActual;
      renderTodo();
    }
  } catch (error) { console.error("Error validando actualizaciones:", error); }
}

async function init(){
  await cargarConfiguracion();          
  await inicializarEstado();            
  poblarSelectLineas(document.getElementById('fLinea'), true);
  poblarSelectLineas(document.getElementById('pLinea'), false);
  document.getElementById('fUsuario').value = state.usuario || '';
  renderTodo();
  renderHorariosAlim();
 actualizarReloj();
  setInterval(actualizarReloj, 1000);
}
init();

document.querySelectorAll('.toggle-password').forEach(btn => {
  btn.addEventListener('click', function() {
    const input = document.getElementById(this.getAttribute('data-target'));
    if (input.type === 'password') { input.type = 'text'; this.textContent = '🙈'; }
    else { input.type = 'password'; this.textContent = '👁️'; }
  });
});

function recalcularUnidadesCajas() {
  const linea = document.getElementById('fLinea').value;
  const op = document.getElementById('fOP').value.trim();
  const prog = buscarProgramacion(linea, op);
  const inputAcumulado = document.getElementById('fAcumulado');
  const errAcumulado = document.getElementById('errAcumulado');
  const rawCajaActual = document.getElementById('cajaActual').value;
  const rawSaldo = document.getElementById('cajaSaldo').value;

  if (errAcumulado) errAcumulado.textContent = '';

  if (!prog || !prog.undPorCaja || prog.undPorCaja <= 0) {
    inputAcumulado.value = '';
    return;
  }

  const ultimaCaja = Number(document.getElementById('ultimaCaja').value || 0);
  const tieneCajaActual = rawCajaActual !== '';
  const tieneSaldo = rawSaldo !== '';

  if (!tieneCajaActual && !tieneSaldo) {
    inputAcumulado.value = '';
    return;
  }

  const cajaIngresada = tieneCajaActual ? Number(rawCajaActual) : ultimaCaja;
  const saldoIngresado = tieneSaldo ? Number(rawSaldo) : 0;

  if (Number.isNaN(cajaIngresada) || cajaIngresada < 0 || Number.isNaN(saldoIngresado) || saldoIngresado < 0) {
    inputAcumulado.value = '';
    return;
  }

  if (cajaIngresada < ultimaCaja) {
    inputAcumulado.value = '';
    if (errAcumulado) errAcumulado.textContent = `La Caja Actual (${cajaIngresada}) no puede ser menor a la Última Caja (${ultimaCaja}).`;
    return;
  }

  if (tieneSaldo && saldoIngresado >= prog.undPorCaja) {
    inputAcumulado.value = '';
    if (errAcumulado) errAcumulado.textContent = `El saldo (${saldoIngresado}) debe ser menor a las unidades por caja (${prog.undPorCaja}). Súmalo como caja completa.`;
    return;
  }

  const cajasNuevas = cajaIngresada - ultimaCaja;
  const unidadesCalculadas = (cajasNuevas * prog.undPorCaja) + saldoIngresado;

  if (unidadesCalculadas > 0) {
    inputAcumulado.value = unidadesCalculadas;
  } else {
    inputAcumulado.value = '';
  }
}

document.getElementById('cajaActual').addEventListener('input', recalcularUnidadesCajas);
document.getElementById('cajaSaldo').addEventListener('input', recalcularUnidadesCajas);
