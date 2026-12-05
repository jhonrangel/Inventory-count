export const C_CU_NEG = 'Cambio Ubicación Negativo';
export const C_CU_POS = 'Cambio Ubicación Positivo';
export const C_QI = 'Cambio Ubicación QI';
export const C_CIERRE_Q = 'Cierre de Q';
export const C_CICLICO = 'Novedad Cíclico';
export const C_CR_NEG = 'Cruce Talla Negativo';
export const C_CR_POS = 'Cruce Talla Positivo';
export const C_FALT = 'Faltante';
export const C_SOBR = 'Sobrante';

export const ORDEN_CLASES = [
  C_CU_NEG,
  C_CU_POS,
  C_QI,
  C_CR_NEG,
  C_CR_POS,
  C_CIERRE_Q,
  C_CICLICO,
  C_FALT,
  C_SOBR,
] as const;

export type Clasificacion = (typeof ORDEN_CLASES)[number];

export const FAMILIA: Record<string, string> = {
  [C_CU_NEG]: 'CU',
  [C_CU_POS]: 'CU',
  [C_QI]: 'QI',
  [C_CR_NEG]: 'CRUCE',
  [C_CR_POS]: 'CRUCE',
  [C_CIERRE_Q]: 'CIERRE_Q',
  [C_CICLICO]: 'CICLICO',
  [C_FALT]: 'FALTANTE',
  [C_SOBR]: 'SOBRANTE',
};

export type ReasonCode =
  | 'Cambio Ubicación'
  | 'Faltante'
  | 'Sobrante'
  | 'Cruce de Tallas Neg'
  | 'Cruce de Tallas Pos'
  | 'Sin Diferencia';

export const ORDEN_REASON_CODES: readonly ReasonCode[] = [
  'Cambio Ubicación',
  'Cruce de Tallas Neg',
  'Cruce de Tallas Pos',
  'Faltante',
  'Sobrante',
  'Sin Diferencia',
] as const;

export const REASON_CODE_BY_CLASIFICACION: Record<Clasificacion, Exclude<ReasonCode, 'Sin Diferencia'>> = {
  [C_CU_NEG]: 'Cambio Ubicación',
  [C_CU_POS]: 'Cambio Ubicación',
  [C_QI]: 'Cambio Ubicación',
  [C_CR_NEG]: 'Cruce de Tallas Neg',
  [C_CR_POS]: 'Cruce de Tallas Pos',
  [C_FALT]: 'Faltante',
  [C_SOBR]: 'Sobrante',
  [C_CIERRE_Q]: 'Sobrante',
  [C_CICLICO]: 'Sobrante',
};

export interface ResumenReasonCode {
  reasonCode: ReasonCode;
  lineas: number;
  unidades: number;
  unidPos: number;
  unidNeg: number;
  neto: number;
  ajusteSwiftlog: number;
  descripcion: string;
}

export type Prioridad = 'Alta' | 'Media' | 'Baja';
export type EstadoAccion = 'Pendiente' | 'En proceso' | 'Ejecutado' | 'Rechazado';
export type SeveridadAlerta = 'Crítica' | 'Alta' | 'Media';

export type CodigoAlerta =
  | 'SIN_2DO_CONTEO'
  | '3ER_CONTEO_RECOMENDADO'
  | '2DO_CONTEO_IGNORADO'
  | 'DIFERENCIA_GRANDE'
  | 'LINEA_DUPLICADA'
  | 'POSIBLE_CRUCE_JUSTIFICADO';

export interface BaseRow {
  idx: number;
  filaExcel: number;
  item: string;
  zona?: string;
  ubicacion: string;
  sku: string;
  articulo: string;
  talla: string;
  div: string;
  saldo: number;
  p1: number;
  p2: number | null;
  diferenciaEstado?: string;
  defProg: number;
  sin2do: boolean;
  dif: number;
  justificacionRaw: string;
  just: '' | 'QI' | 'CIERRE_Q' | 'CICLICO';
  reasonCodeManual: string;
  qtyAjustarManual: number;
}

export interface PlanAccionRow {
  id: number;
  filaBase: number;
  item: string;
  zona?: string;
  ubicacion: string;
  sku: string;
  articulo: string;
  talla: string;
  div: string;
  saldo: number;
  conteo1: number;
  conteo2: number | null;
  definitivo: number;
  difLinea: number;
  clasificacion: Clasificacion;
  reasonCode?: ReasonCode;
  qtyCubierta: number;
  contraparte: string;
  accion: string;
  tipoSwiftlog: string;
  ajusteSwiftlog: number;
  prioridad: Prioridad;
  validacionPrevia: string;
  alertas: string;
  idx: number;
  estado: EstadoAccion;
  responsable: string;
  observaciones: string;
}

export interface CambioUbicacionPar {
  sku: string;
  articulo: string;
  talla: string;
  div: string;
  ubicacionOrigen: string;
  filaOrigen: number;
  ubicacionDestino: string;
  filaDestino: number;
  unidadesMover: number;
  mismoPasillo: 'Sí' | 'No';
  accion: string;
}

export interface CruceTallaPar {
  articulo: string;
  div: string;
  tallaNeg: string;
  skuNeg: string;
  ubicacionNeg: string;
  filaNeg: number;
  tallaPos: string;
  skuPos: string;
  ubicacionPos: string;
  filaPos: number;
  unidadesCruzadas: number;
  accion: string;
}

export interface AlertaControlRow {
  codigo: CodigoAlerta;
  severidad: SeveridadAlerta;
  ubicacion: string;
  sku: string;
  div: string;
  saldo: number;
  conteo1: number;
  conteo2: number | null;
  definitivo: number;
  filaBase: number;
  detalle: string;
  accionRecomendada: string;
}

export interface ComparativoManualRow {
  filaBase: number;
  ubicacion: string;
  sku: string;
  talla: string;
  difLinea: number;
  reasonCodeManual: string;
  clasificacionPrograma: string;
  observacion: string;
}

export interface ResumenClase {
  clasificacion: Clasificacion;
  lineas: number;
  unidPos: number;
  unidNeg: number;
  neto: number;
  ajusteSwiftlog: number;
  manualTabla: number | null;
  difVsManual: number | null;
}

export interface ResumenAlerta {
  codigo: CodigoAlerta;
  casos: number;
  unidadesEnJuego: number | null;
  descripcion: string;
}

export interface ConciliacionResult {
  meta: {
    sourceName: string;
    isSnapshot: boolean;
    sheetName: string;
    headerRow: number;
    umbral: number;
    generatedAt: string;
  };
  totales: {
    lineasTotales: number;
    lineasSinDiferencia?: number;
    unidadesSinDiferencia?: number;
    saldoSwiftlog: number;
    definitivoFisico: number;
    diferenciaNeta: number;
    lineasConNovedad: number;
    porcentajeNovedad: number;
    netoPlanAccion: number;
    cuadraTotal: boolean;
    cuadraCruces: boolean;
    cuadraTraslados: boolean;
    netoManualTabla: number | null;
    difManualVsReal: number | null;
    ajusteNetoPrograma: number;
    ajusteNetoManual: number;
    difAjusteProgVsManual: number;
  };
  resumenClases: ResumenClase[];
  resumenReasonCodes?: ResumenReasonCode[];
  resumenAlertas: ResumenAlerta[];
  plan: PlanAccionRow[];
  cambiosUbicacion: CambioUbicacionPar[];
  crucesTalla: CruceTallaPar[];
  alertas: AlertaControlRow[];
  comparativo: ComparativoManualRow[];
  tablaManual: Record<string, number>;
  avisos: string[];
}

export type TipoConteo = '2do Conteo' | '3er Conteo' | 'Auditoría Cíclica';
export type TurnoConteo = 'Mañana' | 'Tarde' | 'Noche';
export type EstadoConteo = 'Programado' | 'En proceso' | 'Contado' | 'Cerrado';
export type PrioridadConteo = 'Crítica' | 'Alta' | 'Media' | 'Baja';

export interface ConteoProgramadoRecord {
  id: string;
  visibility: 'team';
  conciliacionId: string;
  ubicacion: string;
  sku: string;
  articulo: string;
  talla: string;
  div: string;
  tipoConteo: TipoConteo;
  motivo: string;
  prioridad: PrioridadConteo;
  saldoSwiftlog: number;
  conteo1: number;
  conteo2: number | null;
  conteo3: number | null;
  responsable: string;
  fechaProgramada: string;
  turno: TurnoConteo;
  estado: EstadoConteo;
  notas: string;
  createdByUid: string;
  createdByName: string;
  createdAtIso?: string;
  updatedAtIso?: string;
}

export interface ConciliacionMetaRecord {
  id: string;
  visibility: 'team';
  sourceName: string;
  sheetName: string;
  headerRow: number;
  umbral: number;
  isSnapshot: boolean;
  chunkCount: number;
  createdByUid: string;
  createdByName: string;
  totales: ConciliacionResult['totales'];
  resumenClases: ResumenClase[];
  resumenAlertas: ResumenAlerta[];
  tablaManual: Record<string, number>;
  avisos: string[];
  createdAtIso: string;
  updatedAtIso: string;
}

export interface ActionEditRecord {
  actionId: number;
  estado: EstadoAccion;
  responsable: string;
  observaciones: string;
  updatedByUid: string;
  updatedByName: string;
}

