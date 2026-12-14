/* ==================================================================
   logica.js — Estado, almacenamiento y reglas de negocio (LOCAL)
   ================================================================== */

const state = {
  programacion: [],
  historico: [],
  historialOps: [],
  cortesTurno: [],
  horariosAlim: {},
  cajas: {},
  usuario: '',
  totalUnidadesTeoricas: 0
};

// Llaves únicas para MQ_APP
const FIREBASE_COLLECTION = 'mq_planta';
const FIREBASE_DOC = 'estado_global';

const STORAGE_KEY_PROG = 'mq_programacion_v1';
const STORAGE_KEY_HIST = 'mq_historico_v1';
const STORAGE_KEY_USER = 'mq_usuario_v1';
const STORAGE_KEY_TOTAL_TEORICO = 'mq_total_teorico_v1';
const STORAGE_KEY_CORTES = 'mq_cortes_turno_v1';
const STORAGE_KEY_HISTORIAL_OPS = 'mq_historial_ops_v1';
const STORAGE_KEY_ALIMENTACION = 'mq_alimentacion_v1';
const STORAGE_KEY_CAJAS = 'mq_cajas_v1';

let _unsubFirebase = null;

function getDocEstadoRef(){
  return window.db ? window.db.collection(FIREBASE_COLLECTION).doc(FIREBASE_DOC) : null;
}

/* --- MOTOR CLOUD FIRESTORE + RESPALDO LOCAL --- */
async function storageGet(key){
  try {
    const docRef = getDocEstadoRef();
    if (docRef && key !== STORAGE_KEY_USER) {
      const docSnap = await docRef.get();
      if (docSnap.exists && docSnap.data()[key] !== undefined) {
        return docSnap.data()[key];
      }
    }
    return window.localStorage.getItem(key);
  } catch (error) {
    console.error(`Error leyendo ${key} de Firebase:`, error);
    return window.localStorage.getItem(key);
  }
}

async function storageSet(key, value){
  try {
    window.localStorage.setItem(key, value);
    // El nombre del operador se mantiene local en cada equipo
    if (key === STORAGE_KEY_USER) return true;

    const docRef = getDocEstadoRef();
    if (docRef) {
      await docRef.set({ [key]: value }, { merge: true });
    }
    return true;
  } catch (error) {
    console.error(`Error guardando ${key} en Firebase:`, error);
    return false;
  }
}

function guardarProgramacion(){ return storageSet(STORAGE_KEY_PROG, JSON.stringify(state.programacion)); }
function guardarHistorico(){ return storageSet(STORAGE_KEY_HIST, JSON.stringify(state.historico)); }
function guardarUsuario(){ return storageSet(STORAGE_KEY_USER, state.usuario || ''); }
function guardarTotalTeorico(){ return storageSet(STORAGE_KEY_TOTAL_TEORICO, String(state.totalUnidadesTeoricas || 0)); }
function guardarCortesTurno(){ return storageSet(STORAGE_KEY_CORTES, JSON.stringify(state.cortesTurno)); }
function guardarHistorialOps(){ return storageSet(STORAGE_KEY_HISTORIAL_OPS, JSON.stringify(state.historialOps)); }
function guardarHorariosAlim(){ return storageSet(STORAGE_KEY_ALIMENTACION, JSON.stringify(state.horariosAlim)); }
function guardarCajas(){ return storageSet(STORAGE_KEY_CAJAS, JSON.stringify(state.cajas)); }
function seedProgramacionSiVacio(){ state.programacion = SEED_PROGRAMACION.map(p => ({...p})); }

function seedHistoricoSiVacio(){
  const ahora = new Date();
  const nowDec = toDecimalHour(ahora);
  const PERFILES = [1.08, 0.97, 0.72, 1.01, 0.90, 0.65];

  function transcurridoConWrap(horaInicio, duracion){
    let t = nowDec - horaInicio;
    if (t < 0) t += 24;
    return t;
  }

  let candidatos = state.programacion.filter(p=>{
    const t = transcurridoConWrap(p.horaInicio, p.duracion);
    return t > 0.4 && t <= p.duracion;
  });
  if (!candidatos.length){ candidatos = [state.programacion.find(p=>p.linea==='PROBADORES') || state.programacion[0]]; }

  candidatos.forEach((prog, idx)=>{
    const factor = PERFILES[idx % PERFILES.length];
    const transcurrido = transcurridoConWrap(prog.horaInicio, prog.duracion);
    const checkpoints = transcurrido > 1.3 ? [transcurrido - 1, transcurrido] : [transcurrido];
    checkpoints.forEach(tHrs=>{
      const planTeorico = Math.min(prog.cantidad, Math.max(0, tHrs * prog.uph));
      const acumulado = Math.max(0, Math.round(planTeorico * factor));
      const ts = new Date(ahora.getTime() - (transcurrido - tHrs) * 3600 * 1000);
      registrarProduccion({ linea: prog.linea, op: prog.op, acumuladoStr: String(acumulado), usuario: 'alexi', observacion:'', timestamp: ts, forzarSobreproduccion:true, guardar:false });
    });
  });
  guardarHistorico();
}

const DEFAULT_HORARIOS_MQ = {
  lv_t1_g1: '11:10', lv_t1_g2: '11:20', lv_t1_pausa: '',
  lv_t2_g1: '',      lv_t2_g2: '',      lv_t2_pausa: '',
  lv_t3_g1: '',      lv_t3_g2: '',      lv_t3_pausa: '',
  s_t1_g1: '',       s_t1_g2: '',       s_t1_pausa: '',
  s_t2_g1: '',       s_t2_g2: '',       s_t2_pausa: '',
  s_t3_g1: '',       s_t3_g2: '',       s_t3_pausa: '',
  d_t1_g1: '',       d_t1_g2: '',       d_t1_pausa: '',
  d_t2_g1: '',       d_t2_g2: '',       d_t2_pausa: ''
};

function normalizarHorariosAlim(raw) {
  const resultado = { ...DEFAULT_HORARIOS_MQ };
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : (raw || {});
    ['lv_t1', 'lv_t2', 'lv_t3', 's_t1', 's_t2', 's_t3', 'd_t1', 'd_t2'].forEach(pref => {
      resultado[`${pref}_g1`] = typeof parsed[`${pref}_g1`] === 'string' ? parsed[`${pref}_g1`] : DEFAULT_HORARIOS_MQ[`${pref}_g1`];
      resultado[`${pref}_g2`] = typeof parsed[`${pref}_g2`] === 'string' ? parsed[`${pref}_g2`] : DEFAULT_HORARIOS_MQ[`${pref}_g2`];
      resultado[`${pref}_pausa`] = typeof parsed[`${pref}_pausa`] === 'string' ? parsed[`${pref}_pausa`] : '';
    });
  } catch {}
  return resultado;
}

function aplicarDatosNubeAlEstado(datos) {
  let huboCambios = false;

  const actualizarArray = (key, prop) => {
    if (datos[key] === undefined) return;
    if (datos[key] !== JSON.stringify(state[prop])) {
      try {
        const parsed = JSON.parse(datos[key]);
        if (Array.isArray(parsed)) {
          state[prop] = parsed;
          window.localStorage.setItem(key, datos[key]);
          huboCambios = true;
        }
      } catch {}
    }
  };

  actualizarArray(STORAGE_KEY_PROG, 'programacion');
  actualizarArray(STORAGE_KEY_HIST, 'historico');
  actualizarArray(STORAGE_KEY_HISTORIAL_OPS, 'historialOps');
  actualizarArray(STORAGE_KEY_CORTES, 'cortesTurno');

  state.programacion.forEach(op => {
    if (typeof op.cerrada === 'undefined') op.cerrada = false;
    if (typeof op.iniciada === 'undefined') op.iniciada = false;
  });

  if (datos[STORAGE_KEY_TOTAL_TEORICO] !== undefined) {
    const nuevoTotal = Number(datos[STORAGE_KEY_TOTAL_TEORICO] || 0);
    if (nuevoTotal !== state.totalUnidadesTeoricas) {
      state.totalUnidadesTeoricas = nuevoTotal;
      window.localStorage.setItem(STORAGE_KEY_TOTAL_TEORICO, String(nuevoTotal));
      huboCambios = true;
    }
  }

  if (datos[STORAGE_KEY_ALIMENTACION] !== undefined && datos[STORAGE_KEY_ALIMENTACION] !== JSON.stringify(state.horariosAlim)) {
    state.horariosAlim = normalizarHorariosAlim(datos[STORAGE_KEY_ALIMENTACION]);
    window.localStorage.setItem(STORAGE_KEY_ALIMENTACION, JSON.stringify(state.horariosAlim));
    huboCambios = true;
  }

  if (datos[STORAGE_KEY_CAJAS] !== undefined && datos[STORAGE_KEY_CAJAS] !== JSON.stringify(state.cajas)) {
    try {
      const parsedCajas = JSON.parse(datos[STORAGE_KEY_CAJAS]);
      if (parsedCajas && typeof parsedCajas === 'object') {
        state.cajas = parsedCajas;
        window.localStorage.setItem(STORAGE_KEY_CAJAS, datos[STORAGE_KEY_CAJAS]);
        huboCambios = true;
      }
    } catch {}
  }

  return huboCambios;
}

async function inicializarEstado(){
  let datosIniciales = {};
  const docRef = getDocEstadoRef();

  // 1. Leer una sola vez todo el documento de Firebase (ahorra cuota y acelera carga)
  if (docRef) {
    try {
      const docSnap = await docRef.get();
      if (docSnap.exists) datosIniciales = docSnap.data() || {};
    } catch (e) {
      console.error('Error en lectura inicial de Firebase, usando respaldo local:', e);
    }
  }

  // 2. Respaldo local si alguna llave aún no existe en la nube
  [
    STORAGE_KEY_PROG, STORAGE_KEY_HIST, STORAGE_KEY_TOTAL_TEORICO,
    STORAGE_KEY_CORTES, STORAGE_KEY_HISTORIAL_OPS, STORAGE_KEY_ALIMENTACION, STORAGE_KEY_CAJAS
  ].forEach(key => {
    if (datosIniciales[key] === undefined) {
      const localVal = window.localStorage.getItem(key);
      if (localVal !== null) datosIniciales[key] = localVal;
    }
  });

  state.horariosAlim = { ...DEFAULT_HORARIOS_MQ };
  aplicarDatosNubeAlEstado(datosIniciales);
  state.usuario = window.localStorage.getItem(STORAGE_KEY_USER) || '';

  // 3. Escucha en tiempo real (onSnapshot): cualquier cambio se refleja al instante en todos los dispositivos
  if (docRef && !_unsubFirebase) {
    _unsubFirebase = docRef.onSnapshot((doc) => {
      if (!doc.exists) return;
      const huboCambios = aplicarDatosNubeAlEstado(doc.data() || {});
      if (huboCambios) {
        if (typeof renderDashboard === 'function') renderDashboard();
        if (typeof renderHistorico === 'function') renderHistorico();
        if (typeof renderProgramacion === 'function') renderProgramacion();
        if (typeof renderHistorialCortes === 'function') renderHistorialCortes();
        if (typeof renderHorariosAlim === 'function') renderHorariosAlim();
        if (typeof actualizarOpOptions === 'function') actualizarOpOptions();

        // Actualiza vista de Control Operador sin borrar lo que el operario esté escribiendo en cajaActual/cajaSaldo
        const linea = document.getElementById('fLinea')?.value || '';
        const op = document.getElementById('fOP')?.value?.trim() || '';
        if (typeof renderMiniHistorico === 'function') renderMiniHistorico(linea, op);
        const prog = buscarProgramacion(linea, op);
        const ultimaEl = document.getElementById('ultimaCaja');
        if (prog && ultimaEl) {
          ultimaEl.value = obtenerUltimaCaja(linea, op, prog.esDividida === true);
        }
      }
    }, (error) => {
      console.error('Error en sincronización en tiempo real:', error);
    });
  }
}
/* ---------------- Utilidades de formato y fecha/hora ---------------- */
const fmtInt   = n => Math.round(n||0).toLocaleString('es-CO');
const fmtDec   = (n,d=1) => (n||0).toLocaleString('es-CO', {minimumFractionDigits:d, maximumFractionDigits:d});
const fmtPct0  = n => Math.round((n||0)*100) + '%';
const fmtPct1  = n => ((n||0)*100).toLocaleString('es-CO', {minimumFractionDigits:1, maximumFractionDigits:1}) + '%';

function horaDecimalATexto(h){
  h = ((h % 24) + 24) % 24;
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return String(mm === 60 ? hh+1 : hh % 24).padStart(2,'0') + ':' + String(mm === 60 ? 0 : mm).padStart(2,'0');
}
function toDecimalHour(date){ return date.getHours() + date.getMinutes()/60 + date.getSeconds()/3600; }
function fechaISO(date){ return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`; }
function obtenerFechaOperativa(fechaHora){
  const fecha = new Date(fechaHora);
  if (fecha.getHours() < 14) fecha.setDate(fecha.getDate() - 1);
  return fechaISO(fecha);
}
function fechaTexto(iso){ const [y,m,d] = iso.split('-'); return `${d}/${m}/${y}`; }
function horaTexto(date){ return String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0')+':'+String(date.getSeconds()).padStart(2,'0'); }
function horaDeRegistro(hStr){ return parseInt(hStr.split(':')[0],10); }
function uid(){ return 'r'+Date.now().toString(36)+Math.random().toString(36).slice(2,7); }

function buscarProgramacion(linea, op){
  const l = (linea||'').trim().toUpperCase();
  const o = (op==null? '': String(op)).trim();
  return state.programacion.find(p => p.linea.trim().toUpperCase()===l && String(p.op).trim()===o) || null;
}

function claveUltimaCaja(linea, op) {
  const l = String(linea || '').trim().toUpperCase();
  const o = String(op || '').trim();
  return `ultimaCaja_${l}_${o}`;
}

function obtenerUltimaCaja(linea, op, esDividida = false) {
  const clave = claveUltimaCaja(linea, op);
  if (state.cajas && state.cajas[clave] !== undefined) {
    return Number(state.cajas[clave]);
  }
  const porLinea = localStorage.getItem(clave);
  if (porLinea !== null) return Number(porLinea);
  if (esDividida) return 0;
  const legacy = localStorage.getItem(`ultimaCaja_${String(op || '').trim()}`);
  return legacy !== null ? Number(legacy) : 0;
}

function guardarUltimaCaja(linea, op, valor) {
  const clave = claveUltimaCaja(linea, op);
  if (!state.cajas || typeof state.cajas !== 'object') state.cajas = {};
  state.cajas[clave] = Number(valor);
  localStorage.setItem(clave, String(valor));
  guardarCajas();
}

function registrarInicioTramoOP(prog, fechaInicio){
  const existe = state.historialOps.find(item => item.linea === prog.linea && item.op === prog.op && item.finReal === null);
  if (existe) return;
  state.historialOps.push({ linea: prog.linea, op: prog.op, uph: prog.uph, inicioReal: fechaInicio, finReal: null });
  guardarHistorialOps();
}
function calcularDescuentoAlimentacion(linea, fechaInicio, fechaFin) {
  if (!state.horariosAlim) return 0;
  
  // Regla MQ: Grupo 1 (Líneas 1 a 12), Grupo 2 (Línea 13 a 16, Moldeos, Técnicoll)
  const g1 = ["LINEA 1","LINEA 2","LINEA 3","LINEA 4","LINEA 5","LINEA 6","LINEA 7","LINEA 8","LINEA 9","LINEA 10","LINEA 11","LINEA 12"];
  const g2 = ["LINEA 13","LINEA 14","LINEA 15","LINEA 16","MOLDEO 1","TECNICOLL"];
  
  const lin = (linea || '').trim().toUpperCase();
  let grupo = g1.includes(lin) ? 1 : (g2.includes(lin) ? 2 : (lin === 'GENERAL' ? 1 : 0));
  
  let descuentoHoras = 0;
  const pausasAplicadas = new Set();
  const getDiaOperativo = (fecha) => { const d = new Date(fecha); if (d.getHours() < 6) d.setDate(d.getDate() - 1); d.setHours(0,0,0,0); return d; };

  const diaOpInicio = getDiaOperativo(fechaInicio);
  const diaOpFin = getDiaOperativo(fechaFin);
  
  let currentOp = new Date(diaOpInicio);
  while(currentOp <= diaOpFin) {
     const dayOfWeek = currentOp.getDay(); 
     let pfx = dayOfWeek === 6 ? 's' : (dayOfWeek === 0 ? 'd' : 'lv');
     
     ['t1', 't2', 't3'].forEach(t => {
        if (grupo > 0) {
           const horaAlim = state.horariosAlim[`${pfx}_${t}_g${grupo}`];
           if (horaAlim) {
              const [h, m] = horaAlim.split(':').map(Number);
              if (!Number.isNaN(h)) {
                 const inicioPausa = new Date(currentOp);
                 if (t === 't3' && h < 14) inicioPausa.setDate(inicioPausa.getDate() + 1);
                 inicioPausa.setHours(h, m, 0, 0);
                 const pausaId = `ALIM_${inicioPausa.getTime()}`;
                 if (!pausasAplicadas.has(pausaId)) {
                    const pausaFin = new Date(inicioPausa.getTime() + (50 * 60000));
                    const maxInicio = new Date(Math.max(fechaInicio, inicioPausa));
                    const minFin = new Date(Math.min(fechaFin, pausaFin));
                    if (maxInicio < minFin) { descuentoHoras += (minFin - maxInicio) / 3600000; pausasAplicadas.add(pausaId); }
                 }
              }
           }
        }
        const horaPausa = state.horariosAlim[`${pfx}_${t}_pausa`];
        if (horaPausa) {
           const [hp, mp] = horaPausa.split(':').map(Number);
           if (!Number.isNaN(hp)) {
              const inicioPausaActiva = new Date(currentOp);
              if (t === 't3' && hp < 14) inicioPausaActiva.setDate(inicioPausaActiva.getDate() + 1);
              inicioPausaActiva.setHours(hp, mp, 0, 0);
              const pausaActivaId = `PAUSA_${inicioPausaActiva.getTime()}`;
              if (!pausasAplicadas.has(pausaActivaId)) {
                 const pausaActivaFin = new Date(inicioPausaActiva.getTime() + (10 * 60000));
                 const maxInicioP = new Date(Math.max(fechaInicio, inicioPausaActiva));
                 const minFinP = new Date(Math.min(fechaFin, pausaActivaFin));
                 if (maxInicioP < minFinP) { descuentoHoras += (minFinP - maxInicioP) / 3600000; pausasAplicadas.add(pausaActivaId); }
              }
           }
        }
     });
     currentOp.setDate(currentOp.getDate() + 1);
  }
  return Math.min(descuentoHoras, 3.0); 
}

// --- MEDICIÓN HORA A HORA ANCLADA A HORAS EN PUNTO ---
function obtenerProximaHoraEnPunto(fechaBase){
  const d = new Date(fechaBase);
  if (d.getMinutes() > 0 || d.getSeconds() > 0 || d.getMilliseconds() > 0){
    d.setHours(d.getHours() + 1, 0, 0, 0);
  } else {
    d.setMinutes(0, 0, 0);
  }
  return d;
}

function calcularHorasEfectivasHasta(linea, prog, fechaReferencia){
  if (!prog || Number(prog.uph || 0) <= 0) return 0;

  const tramosOp = state.historialOps.filter(
    item => item.linea.trim().toUpperCase() === linea.trim().toUpperCase() && String(item.op).trim() === String(prog.op).trim()
  );

  let horasBrutas = 0;
  let descuentoPausas = 0;

  if (tramosOp.length > 0){
    tramosOp.forEach(tramo => {
      if (!tramo.inicioReal) return;
      const inicio = new Date(tramo.inicioReal);
      const finCrudo = tramo.finReal ? new Date(tramo.finReal) : fechaReferencia;
      const fin = finCrudo < fechaReferencia ? finCrudo : fechaReferencia;
      if (fin > inicio){
        horasBrutas += (fin - inicio) / 3600000;
        descuentoPausas += calcularDescuentoAlimentacion(linea, inicio, fin);
      }
    });
  } else {
    const inicioProg = new Date(fechaReferencia);
    const hIni = Math.floor(Number(prog.horaInicio || 0));
    const minIni = Math.round((Number(prog.horaInicio || 0) - hIni) * 60);
    inicioProg.setHours(hIni, minIni, 0, 0);
    if (String(prog.turno || '').toUpperCase() === 'T3' && inicioProg > fechaReferencia){
      inicioProg.setDate(inicioProg.getDate() - 1);
    }
    if (fechaReferencia > inicioProg){
      horasBrutas = (fechaReferencia - inicioProg) / 3600000;
      descuentoPausas = calcularDescuentoAlimentacion(linea, inicioProg, fechaReferencia);
    }
  }

  let horasNetas = Math.max(0, horasBrutas - descuentoPausas);
  if (Number.isFinite(Number(prog.duracion)) && Number(prog.duracion) > 0){
    horasNetas = Math.min(horasNetas, Number(prog.duracion));
  }
  return horasNetas;
}

function calcularMetaHoraEnPunto(linea, prog, ahora){
  const uph = Number(prog.uph || 0);
  if (uph <= 0) return { metaHora: 0, planAcumuladoHito: 0, horaCorteLabel: '--:--' };

  const tramoActivo = state.historialOps.find(
    item => item.linea.trim().toUpperCase() === linea.trim().toUpperCase() && String(item.op).trim() === String(prog.op).trim() && item.finReal === null
  );
  const inicioRef = tramoActivo && tramoActivo.inicioReal ? new Date(tramoActivo.inicioReal) : ahora;
  const primeraHoraEnPunto = obtenerProximaHoraEnPunto(inicioRef);

  const fechaHito = ahora <= primeraHoraEnPunto ? primeraHoraEnPunto : obtenerProximaHoraEnPunto(ahora);

  const horasEfectivasHito = calcularHorasEfectivasHasta(linea, prog, fechaHito);
  const horasEfectivasInicio = calcularHorasEfectivasHasta(linea, prog, inicioRef);

  let planAcumuladoHito = horasEfectivasHito * uph;
  if (Number(prog.cantidad) > 0 && planAcumuladoHito > Number(prog.cantidad)){
    planAcumuladoHito = Number(prog.cantidad);
  }

  const horasDelTramoActual = Math.max(0, horasEfectivasHito - horasEfectivasInicio);
  const metaHora = ahora > primeraHoraEnPunto ? Math.min(uph, horasDelTramoActual * uph || uph) : (horasDelTramoActual * uph);

  const hh = String(fechaHito.getHours()).padStart(2, '0');
  const mm = String(fechaHito.getMinutes()).padStart(2, '0');

  return {
    metaHora: Math.round(metaHora),
    planAcumuladoHito,
    horaCorteLabel: `${hh}:${mm}`
  };
}

function registrarProduccion(opts){
  const { linea: lineaIn, op: opIn, acumuladoStr, usuario, observacion, timestamp, forzarSobreproduccion, guardar = true, cajaAnterior = null, cajaActual = null, cajaSaldo = 0 } = opts;
  const linea = (lineaIn || '').trim();
  if (!linea) return { ok:false, icon:'warning', title:'Dato obligatorio', message:'Seleccione una línea.' };
  const op = (opIn == null ? '' : String(opIn)).trim();
  if (!op) return { ok:false, icon:'warning', title:'Dato obligatorio', message:'Seleccione o escriba una OP.' };
  const cantidadHora = Number(acumuladoStr);
  if (acumuladoStr === '' || acumuladoStr == null || Number.isNaN(cantidadHora)) return { ok:false, icon:'warning', title:'Dato incorrecto', message:'Digite las unidades producidas en la hora.' };
  if (cantidadHora < 0) return { ok:false, icon:'warning', title:'Dato incorrecto', message:'Las unidades producidas en la hora no pueden ser negativas.' };
  
  const ahora = timestamp || new Date();
  const prog = buscarProgramacion(linea, op);
  if (!prog) return { ok:false, icon:'error', title:'OP no válida', message:`La OP ${op} no pertenece a la línea ${linea} o no está disponible en Programación.` };
  if (prog.cerrada === true) return { ok:false, icon:'warning', title:'OP cerrada', message:`La OP ${op} fue cerrada y ya no admite registros.\n\nSolicite reapertura al Analista si necesita continuar.` };
  if (prog.iniciada !== true) return { ok:false, icon:'warning', title:'OP no iniciada', message:`La OP ${op} aún no se ha iniciado.\n\nDebe presionar el botón "▶ INICIAR OP" antes de poder registrar producción.` };

  registrarInicioTramoOP(prog, ahora.toISOString());

  const previos = state.historico.filter(r => r.linea.toUpperCase() === linea.toUpperCase() && String(r.op).trim() === op).sort((a,b) => a.ts.localeCompare(b.ts));
  const acumuladoAnterior = previos.length ? previos[previos.length - 1].acumulado : 0;
  const acumuladoNum = acumuladoAnterior + cantidadHora;

  if (prog.cantidad > 0 && acumuladoNum > prog.cantidad && !forzarSobreproduccion){
    return { ok:'confirm', icon:'warning', title:'Confirmar sobreproducción', message:`El acumulado supera la cantidad programada de ${fmtInt(prog.cantidad)} unidades.\n¿Desea guardar el registro?`, pending:{ linea, op, acumuladoStr, usuario, observacion, timestamp, guardar } };
  }

  const metaHito = calcularMetaHoraEnPunto(linea, prog, ahora);
  const planAcumulado = metaHito.planAcumuladoHito;
  const objetivoHora = metaHito.metaHora > 0 ? metaHito.metaHora : Number(prog.uph || 0);

  const diferencia = acumuladoNum - planAcumulado;
  const cumplimiento = objetivoHora > 0 ? Number(cantidadHora) / objetivoHora : 0;

  let estado = 'PENDIENTE';
  if (objetivoHora > 0) {
    estado = cumplimiento >= 1 ? 'ADELANTADO' : (cumplimiento >= 0.95 ? 'EN TIEMPO' : 'ATRASADO');
  }

  let estadoHora = 'NO CUMPLE';
  let colorEstadoHora = 'rojo';

  if (objetivoHora > 0 && cantidadHora >= objetivoHora && cantidadHora <= (objetivoHora + 5)) {
    estadoHora = 'CUMPLE';
    colorEstadoHora = 'verde';
  } else if (objetivoHora > 0 && cantidadHora > (objetivoHora + 5)) {
    estadoHora = 'SUPERA';
    colorEstadoHora = 'azul';
  }
  const record = {
    id: uid(), ts: ahora.toISOString(), fecha: fechaISO(ahora), fechaOperativa: obtenerFechaOperativa(ahora), hora: horaTexto(ahora),
    linea, op, acumulado: acumuladoNum, usuario: (usuario || '').trim() || 'Operador', observacion: (observacion || '').trim(),
    cantidadHora, planAcumulado, diferencia, cumplimiento, estado, estadoHora, colorEstadoHora, uphPlan: prog.uph, producto: prog.producto,
    cajaAnterior, cajaActual, cajaSaldo
  };

  state.historico.push(record);
  if (guardar) guardarHistorico();
  return { ok:true, record, cantidadHora, cumplimiento };
}

async function eliminarRegistroHistorico(idRegistro){
  const idx = state.historico.findIndex(r => r.id === idRegistro);
  if (idx === -1) return { ok: false, message: 'No se encontró la captura seleccionada.' };

  const eliminado = state.historico[idx];
  const lineaNorm = String(eliminado.linea || '').trim().toUpperCase();
  const opNorm = String(eliminado.op || '').trim();

  // Verificar si el registro eliminado era el último de esa OP
  const registrosOpAntes = state.historico
    .filter(r => String(r.linea || '').trim().toUpperCase() === lineaNorm && String(r.op || '').trim() === opNorm)
    .sort((a, b) => a.ts.localeCompare(b.ts));
  const eraElUltimo = registrosOpAntes.length > 0 && registrosOpAntes[registrosOpAntes.length - 1].id === eliminado.id;

  // 1. Eliminar definitivamente del Histórico
  state.historico.splice(idx, 1);

  // 2. Recalcular acumulados y diferencias de los registros restantes de la misma OP
  const restantesOp = state.historico
    .filter(r => String(r.linea || '').trim().toUpperCase() === lineaNorm && String(r.op || '').trim() === opNorm)
    .sort((a, b) => a.ts.localeCompare(b.ts));

  let acumuladoCorrido = 0;
  restantesOp.forEach(r => {
    acumuladoCorrido += Number(r.cantidadHora || 0);
    r.acumulado = acumuladoCorrido;
    r.diferencia = r.acumulado - Number(r.planAcumulado || 0);
  });

  // 3. Restaurar "Última Caja" de ESA línea específica (respetando su caja inicial)
  const progActual = buscarProgramacion(eliminado.linea, opNorm);
  const cajaBaseInicio = progActual && Number(progActual.cajaInicial) > 1
    ? Number(progActual.cajaInicial) - 1
    : 0;

  let ultimaCajaRestaurada = cajaBaseInicio;
  if (restantesOp.length === 0) {
    ultimaCajaRestaurada = cajaBaseInicio;
  } else {
    const ultimoConCaja = restantesOp.slice().reverse().find(r => r.cajaActual !== null && r.cajaActual !== undefined && !Number.isNaN(Number(r.cajaActual)));
    if (ultimoConCaja) {
      ultimaCajaRestaurada = Number(ultimoConCaja.cajaActual);
    } else if (eraElUltimo && eliminado.cajaAnterior !== null && eliminado.cajaAnterior !== undefined && !Number.isNaN(Number(eliminado.cajaAnterior))) {
      ultimaCajaRestaurada = Number(eliminado.cajaAnterior);
    } else {
      ultimaCajaRestaurada = obtenerUltimaCaja(eliminado.linea, opNorm, progActual?.esDividida === true);
    }
  }

  guardarUltimaCaja(eliminado.linea, opNorm, ultimaCajaRestaurada);
  await guardarHistorico();

  return { ok: true, eliminado, ultimaCajaRestaurada };
}

function computeDashboard(){
  const fecha = obtenerFechaOperativa(new Date());
  const regsHoy = state.historico.filter(r => obtenerFechaOperativa(r.ts) === fecha);
  const unidadesProducidas = regsHoy.reduce((s,r)=>s+r.cantidadHora, 0);
 const planDelDia = Number(state.totalUnidadesTeoricas) > 0
    ? Number(state.totalUnidadesTeoricas)
    : state.programacion
        .filter(programa => programa.esDividida !== true)
        .reduce((total, programa) => {
          const cantidad = Number(programa.cantidad);
          return total + (Number.isFinite(cantidad) ? cantidad : 0);
        }, 0);
  const cumplimientoGlobal = planDelDia > 0 ? unidadesProducidas/planDelDia : 0;
  const registros = regsHoy.filter(r=>r.op).length;
  
  const ultimosEstadosPorLinea = {};
  regsHoy.forEach(registro => {
    if (!ultimosEstadosPorLinea[registro.linea] || registro.ts > ultimosEstadosPorLinea[registro.linea].ts){ ultimosEstadosPorLinea[registro.linea] = registro; }
  });

  const lineasNoCumplen = Object.values(ultimosEstadosPorLinea).filter(registro => registro.estadoHora === 'NO CUMPLE').length;
  const lineasActivas = new Set(regsHoy.filter(r=>r.cantidadHora>0).map(r=>r.linea)).size;

  const porLinea = LINEAS.map(linea=>{
    const regs = regsHoy.filter(r=>r.linea===linea);
    const unidades = regs.reduce((s,r)=>s+r.cantidadHora, 0);
    
    let plan = 0;
    const opsDelDia = [...new Set(regs.map(r => String(r.op)))];
    opsDelDia.forEach(opName => {
      const regsOp = regs.filter(r => String(r.op) === opName).sort((a,b) => a.ts.localeCompare(b.ts));
      if(regsOp.length > 0) plan += regsOp[regsOp.length - 1].planAcumulado;
    });

    const diferencia = unidades - plan;
    const prog = state.programacion.find(p=>p.linea===linea);

    let opActiva = '', uphPlan = prog ? prog.uph : 0, uphReal = 0;
    const sinRegistros = !regs.length;
    if (regs.length){
      const ultimo = regs.slice().sort((a,b)=>a.ts.localeCompare(b.ts)).pop();
      opActiva = ultimo.op;
      uphPlan = ultimo.uphPlan;
      uphReal = ultimo.cantidadHora;
    }

    const cumplimiento = uphPlan > 0 ? (uphReal / uphPlan) : 0;
    let estado = 'SIN REGISTRO';
    if (regs.length){
      const ultimo = regs.slice().sort((a,b)=>a.ts.localeCompare(b.ts)).pop();
      estado = ultimo.estadoHora || 'SIN REGISTRO';
    }

    let inicioReal = null;
    const opBusqueda = opActiva || (prog ? prog.op : '');
    if (opBusqueda) {
      const tramos = state.historialOps.filter(item => item.linea === linea && String(item.op) === String(opBusqueda));
      if (tramos.length > 0) {
        const tramoActivo = tramos.find(t => t.finReal === null) || tramos[tramos.length - 1];
        if (tramoActivo && tramoActivo.inicioReal) inicioReal = tramoActivo.inicioReal;
      }
    }
    return { linea, opActiva, unidades, plan, diferencia, cumplimiento, uphPlan, uphReal, estado, sinRegistros, opProgramada: prog ? prog.op : '', inicioReal };
  });

  const horas = [];
  for (let horaOperativa = 14; horaOperativa <= 37; horaOperativa++) {
    const horaReloj = ((horaOperativa % 24) + 24) % 24;
    const registrosHora = regsHoy.filter(registro => horaDeRegistro(registro.hora) === horaReloj);
    const realHora = registrosHora.reduce((total, registro) => total + Number(registro.cantidadHora || 0), 0);
    const planHora = registrosHora.reduce((total, registro) => total + Number(registro.uphPlan || 0), 0);
    horas.push({ hora: horaOperativa, real: realHora, plan: planHora });
  }

  return { fecha, unidadesProducidas, planDelDia, cumplimientoGlobal, registros, lineasNoCumplen, lineasActivas, porLinea, horas };
}

function obtenerDefinicionTurnos(fechaObj) {
  const dia = fechaObj.getDay();
  const hora = fechaObj.getHours() + (fechaObj.getMinutes() / 60);
  const esHorarioSabado = (dia === 6 && hora >= 6) || (dia === 0 && hora < 6);
  if (esHorarioSabado) {
    return {
      T1: { turno: 'T1', inicio: 6, fin: 13 },
      T2: { turno: 'T2', inicio: 13, fin: 20 },
      T3: { turno: 'T3', inicio: 20, fin: 30 }
    };
  }
  return {
    T1: { turno: 'T1', inicio: 6, fin: 14 },
    T2: { turno: 'T2', inicio: 14, fin: 22 },
    T3: { turno: 'T3', inicio: 22, fin: 30 }
  };
}

function obtenerTurnoActual(fechaParam = new Date()){
  const definicion = obtenerDefinicionTurnos(fechaParam);
  const horaReal = fechaParam.getHours() + (fechaParam.getMinutes() / 60);
  const horaOperativa = horaReal < 6 ? horaReal + 24 : horaReal;
  if (horaOperativa >= definicion.T1.inicio && horaOperativa < definicion.T1.fin) return definicion.T1;
  if (horaOperativa >= definicion.T2.inicio && horaOperativa < definicion.T2.fin) return definicion.T2;
  return definicion.T3;
}

function calcularTiempoEfectivoTurno(){
  const ahora = new Date();
  const turno = obtenerTurnoActual(ahora);
  const inicioTurnoReal = turno.inicio >= 24 ? turno.inicio - 24 : turno.inicio;
  const inicioTurnoFecha = new Date(ahora);
  inicioTurnoFecha.setHours(Math.floor(inicioTurnoReal), 0, 0, 0);

  const horaActual = ahora.getHours() + ahora.getMinutes() / 60;
  if (turno.turno === 'T3' && horaActual < 6) {
    inicioTurnoFecha.setDate(inicioTurnoFecha.getDate() - 1);
  }

  const horasTranscurridas = Math.max(0, (ahora - inicioTurnoFecha) / 3600000);
  const descuento = calcularDescuentoAlimentacion('GENERAL', inicioTurnoFecha, ahora);
  return { turno: turno.turno, horasEfectivas: Math.max(0, horasTranscurridas - descuento) };
}

function calcularProgramadoLineaCorte(linea, fechaCorte){
  const corte = new Date(fechaCorte);
  const datosTurno = obtenerTurnoActual(corte);
  const inicioTurnoReal = datosTurno.inicio >= 24 ? datosTurno.inicio - 24 : datosTurno.inicio;
  const inicioTurnoFecha = new Date(corte);
  inicioTurnoFecha.setHours(Math.floor(inicioTurnoReal), 0, 0, 0);
  const horaCorteDecimal = corte.getHours() + (corte.getMinutes() / 60);
  if (datosTurno.turno === 'T3' && horaCorteDecimal < 6) inicioTurnoFecha.setDate(inicioTurnoFecha.getDate() - 1);

  let totalProgramado = 0;
  let horasTotales = 0;
  let descuentoTotal = 0;
  const tramosLinea = state.historialOps.filter(x => x.linea === linea);

  tramosLinea.forEach(function(tramo){
    if (!tramo.inicioReal) return;
    const inicioReal = new Date(tramo.inicioReal);
    const finReal = tramo.finReal ? new Date(tramo.finReal) : corte;
    let inicioTramo = new Date(inicioReal);
    let finTramo = new Date(finReal);

    if (finTramo <= inicioTurnoFecha) return;
    if (inicioTramo < inicioTurnoFecha) inicioTramo = new Date(inicioTurnoFecha);
    const horas = (finTramo - inicioTramo) / 3600000;
    if (horas <= 0) return;

    horasTotales += horas;
    totalProgramado += horas * Number(tramo.uph || 0);
    // Descuenta automáticamente Grupo 1 o Grupo 2 de alimentación (50m) + Pausa Activa (10m)
    descuentoTotal += calcularDescuentoAlimentacion(linea, inicioTramo, finTramo);
  });

  const horasTurnoTranscurridas = (corte - inicioTurnoFecha) / 3600000;
  if (horasTotales > horasTurnoTranscurridas && horasTurnoTranscurridas > 0) {
    totalProgramado = totalProgramado * (horasTurnoTranscurridas / horasTotales);
    horasTotales = horasTurnoTranscurridas;
  }

  if (horasTotales > 0) {
    const horasDescuento = Math.min(descuentoTotal, horasTotales);
    if (horasDescuento > 0) {
      const uphPromedio = totalProgramado / horasTotales;
      totalProgramado -= (horasDescuento * uphPromedio);
    }
  }
  return Math.max(0, totalProgramado);
}

function calcularCorteTurno(){
  const datosTurno = calcularTiempoEfectivoTurno();
  const fechaCorte = new Date().toISOString();
  const fechaOperativa = obtenerFechaOperativa(new Date());
  const resultado = [];
  const lineasUnicas = [...new Set(state.programacion.map(x => x.linea))];
  let totalProgramado = 0;
  let totalReal = 0;

  lineasUnicas.forEach(function(linea){
    const programado = calcularProgramadoLineaCorte(linea, fechaCorte);
    const real = state.historico.filter(r => r.linea === linea && r.fechaOperativa === fechaOperativa).reduce((total, r) => total + Number(r.cantidadHora || 0), 0);
    const opActiva = state.programacion.find(p => p.linea === linea && p.iniciada === true && p.cerrada !== true);
    const uphActual = opActiva ? Number(opActiva.uph || 0) : 0;
    const cumplimiento = programado > 0 ? real / programado : (real > 0 ? 1 : 0);
    totalProgramado += programado;
    totalReal += real;
    resultado.push({ linea, programado: Math.round(programado), uph: uphActual, real: Math.round(real), cumplimiento });
  });

  const cumplimientoGlobal = totalProgramado > 0 ? totalReal / totalProgramado : 0;
  return { turno: datosTurno.turno, horasEfectivas: datosTurno.horasEfectivas, totalProgramado: Math.round(totalProgramado), totalReal: Math.round(totalReal), cumplimientoGlobal, detalle: resultado };
}