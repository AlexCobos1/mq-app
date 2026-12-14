/* ==================================================================
   datos.js — Datos maestros y configuración MQ_APP
   ================================================================== */
const LINEAS_RESPALDO = [
  "LINEA 1", "LINEA 2", "LINEA 3", "LINEA 4", "LINEA 5",
  "LINEA 6", "LINEA 7", "LINEA 8", "LINEA 9", "LINEA 10",
  "LINEA 11", "LINEA 12", "LINEA 13", "LINEA 14", "LINEA 15", "LINEA 16",
  "MOLDEO 1", "TECNICOLL"
];

const SEED_PROGRAMACION_RESPALDO = [
  { linea: "LINEA 2", op: "12752405", codigo: "20-0121225", producto: "CZ SL POLV COMPACTO UPG 200C", uph: 1300, horaInicio: 6, duracion: 7.51, cantidad: 1964 }
];

const ANALISTA_PIN_RESPALDO = 'Analista123';
const AUXILIAR_PIN_RESPALDO = 'auxiliar123';

let LINEAS = LINEAS_RESPALDO.slice();
let SEED_PROGRAMACION = SEED_PROGRAMACION_RESPALDO.map(p=>({...p}));
let ANALISTA_PIN = ANALISTA_PIN_RESPALDO;
let AUXILIAR_PIN = AUXILIAR_PIN_RESPALDO;

function turnoDe(horaInicio){
  if (horaInicio >= 6 && horaInicio < 14) return 'T1';
  if (horaInicio >= 14 && horaInicio < 22) return 'T2';
  return 'T3';
}

async function cargarJSON(ruta){
  try{
    const resp = await fetch(ruta);
    if (!resp.ok) return null;
    return await resp.json();
  }catch(e){
    return null; 
  }
}

async function cargarConfiguracion(){
  const [config, parametros, progInicial] = await Promise.all([
    cargarJSON('../json/config.json'),
    cargarJSON('../json/parametros.json'),
    cargarJSON('../json/programacion-inicial.json'),
  ]);

  if (config && typeof config.claveAnalista === 'string' && config.claveAnalista.trim() !== '') ANALISTA_PIN = config.claveAnalista.trim();
  if (config && typeof config.claveAuxiliar === 'string' && config.claveAuxiliar.trim() !== '') AUXILIAR_PIN = config.claveAuxiliar.trim();
  
  const tituloEl = document.querySelector('.brand-text b');
  const subtituloEl = document.querySelector('.brand-text span');
  if (config && config.tituloApp && tituloEl) tituloEl.textContent = config.tituloApp;
  if (config && config.subtituloApp && subtituloEl) subtituloEl.textContent = config.subtituloApp;
  if (config && config.tituloApp) document.title = config.tituloApp + ' · Dashboard';

  if (parametros && Array.isArray(parametros.lineas) && parametros.lineas.length) LINEAS = parametros.lineas;

  if (progInicial && Array.isArray(progInicial.programacion) && progInicial.programacion.length){
    SEED_PROGRAMACION = progInicial.programacion;
  }
}