import * as XLSX from 'xlsx';
import {
  AlertaControlRow,
  BaseRow,
  C_CIERRE_Q,
  C_CICLICO,
  C_CR_NEG,
  C_CR_POS,
  C_CU_NEG,
  C_CU_POS,
  C_FALT,
  C_QI,
  C_SOBR,
  CambioUbicacionPar,
  Clasificacion,
  CodigoAlerta,
  ComparativoManualRow,
  ConciliacionResult,
  CruceTallaPar,
  FAMILIA,
  ORDEN_CLASES,
  ORDEN_REASON_CODES,
  PlanAccionRow,
  Prioridad,
  REASON_CODE_BY_CLASIFICACION,
  ReasonCode,
  ResumenAlerta,
  ResumenClase,
  ResumenReasonCode,
} from './types';

const REASON_DESCRIPCION: Record<ReasonCode, string> = {
  'Cambio Ubicación': 'Mismo SKU en distinta ubicación (− y +): solo traslado en Swiftlog, sin ajuste.',
  'Cruce de Tallas Neg': 'Mismo artículo, talla faltante (−) compensada con talla sobrante (+).',
  'Cruce de Tallas Pos': 'Mismo artículo, talla sobrante (+) compensada con talla faltante (−).',
  Faltante: 'Unidades faltantes sin contraparte para cruzar; validar antes de ajuste negativo.',
  Sobrante: 'Unidades sobrantes sin contraparte (o justificadas por cierre/cíclico); validar origen.',
  'Sin Diferencia': 'Conteo definitivo igual al saldo Swiftlog; sin novedad ni ajuste requerido.',
};

export function getPlanRowReasonCode(p: PlanAccionRow): ReasonCode {
  return p.reasonCode ?? REASON_CODE_BY_CLASIFICACION[p.clasificacion] ?? 'Sobrante';
}

export function buildResumenReasonCodes(
  plan: PlanAccionRow[],
  lineasTotales: number,
  lineasConNovedad: number,
  unidadesSinDiferencia = 0
): ResumenReasonCode[] {
  const byReason = new Map<ReasonCode, PlanAccionRow[]>();
  for (const rc of ORDEN_REASON_CODES) byReason.set(rc, []);
  for (const p of plan) {
    const rc = getPlanRowReasonCode(p);
    byReason.get(rc)?.push(p);
  }

  return ORDEN_REASON_CODES.map((rc) => {
    if (rc === 'Sin Diferencia') {
      const lineas = Math.max(0, lineasTotales - lineasConNovedad);
      return {
        reasonCode: rc,
        lineas,
        unidades: unidadesSinDiferencia,
        unidPos: 0,
        unidNeg: 0,
        neto: 0,
        ajusteSwiftlog: 0,
        descripcion: REASON_DESCRIPCION[rc],
      };
    }
    const subset = byReason.get(rc) ?? [];
    const unidPos = subset.filter((p) => p.qtyCubierta > 0).reduce((s, p) => s + p.qtyCubierta, 0);
    const unidNeg = subset.filter((p) => p.qtyCubierta < 0).reduce((s, p) => s + p.qtyCubierta, 0);
    const neto = unidPos + unidNeg;
    const unidades = subset.reduce((s, p) => s + Math.abs(p.qtyCubierta), 0);
    const ajusteSwiftlog = subset.reduce((s, p) => s + p.ajusteSwiftlog, 0);
    return {
      reasonCode: rc,
      lineas: subset.length,
      unidades,
      unidPos,
      unidNeg,
      neto,
      ajusteSwiftlog,
      descripcion: REASON_DESCRIPCION[rc],
    };
  });
}

function aisle(ubic: string): string {
  return ubic.split('.')[0] || '';
}

function fmtNum(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

function toNum(v: unknown, fallback = 0): number {
  if (v === null || v === undefined || v === '') return fallback;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : fallback;
}

function toNullableNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
}

function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function emparejar(
  neg: number[],
  pos: number[],
  rem: Map<number, number>,
  rowsByIdx: Map<number, BaseRow>
): Array<[number, number, number]> {
  const pares: Array<[number, number, number]> = [];
  while (true) {
    const cn = neg.filter((i) => (rem.get(i) ?? 0) > 0);
    const cp = pos.filter((i) => (rem.get(i) ?? 0) > 0);
    if (cn.length === 0 || cp.length === 0) break;

    let bestN = cn[0];
    let bestP = cp[0];
    let bestAisleMatch = -1;
    let bestQty = -1;

    for (const n of cn) {
      const rn = rowsByIdx.get(n)!;
      const an = aisle(rn.ubicacion);
      const qn = rem.get(n) ?? 0;
      for (const p of cp) {
        const rp = rowsByIdx.get(p)!;
        const ap = aisle(rp.ubicacion);
        const qp = rem.get(p) ?? 0;
        const aisleMatch = an === ap ? 1 : 0;
        const qty = Math.min(qn, qp);
        if (aisleMatch > bestAisleMatch || (aisleMatch === bestAisleMatch && qty > bestQty)) {
          bestAisleMatch = aisleMatch;
          bestQty = qty;
          bestN = n;
          bestP = p;
        }
      }
    }

    const q = Math.min(rem.get(bestN) ?? 0, rem.get(bestP) ?? 0);
    if (q <= 0) break;
    rem.set(bestN, (rem.get(bestN) ?? 0) - q);
    rem.set(bestP, (rem.get(bestP) ?? 0) - q);
    pares.push([bestN, bestP, q]);
  }
  return pares;
}

function familiaManual(r: BaseRow): Set<string> {
  const rc = r.reasonCodeManual.trim();
  const j = r.just;
  if (rc === 'Cambio Ubicación') return new Set(['CU']);
  if (rc === 'Cambio Ubicación QI') return new Set(['QI']);
  if (rc === 'Cruce de Tallas Neg' || rc === 'Cruce de Tallas Pos') return new Set(['CRUCE']);
  if (rc === 'Cruce de talla Neg / Faltante') return new Set(['CRUCE', 'FALTANTE']);
  if (rc === 'Cruce de talla Pos / Sobrante') return new Set(['CRUCE', 'SOBRANTE']);
  if (rc === 'Cruce de talla Pos / Cierre de Q') return new Set(['CRUCE', 'CIERRE_Q']);
  if (rc === 'Faltante') return new Set(['FALTANTE']);
  if (rc === 'Sobrante') return j === 'CIERRE_Q' || j === 'CICLICO' ? new Set([j]) : new Set(['SOBRANTE']);
  return rc ? new Set([rc]) : new Set();
}

export function ejecutarConciliacion(
  rows: BaseRow[],
  options: {
    umbral: number;
    tablaManual?: Record<string, number>;
    ajusteManualOverride?: number;
    sourceName: string;
    isSnapshot: boolean;
    sheetName?: string;
    headerRow?: number;
    avisos?: string[];
  }
): ConciliacionResult {
  const {
    umbral,
    tablaManual = {},
    ajusteManualOverride,
    sourceName,
    isSnapshot,
    sheetName = 'Base',
    headerRow = 2,
    avisos = [],
  } = options;

  const rowsByIdx = new Map<number, BaseRow>();
  for (const r of rows) rowsByIdx.set(r.idx, r);

  const plan: PlanAccionRow[] = [];
  const paresCu: CambioUbicacionPar[] = [];
  const paresCr: CruceTallaPar[] = [];
  const alertas: AlertaControlRow[] = [];

  const nov = rows.filter((r) => r.dif !== 0);
  const justSet = new Set<number>();
  const justRows: BaseRow[] = [];
  const poolRows: BaseRow[] = [];

  for (const r of nov) {
    if (r.just !== '' && r.dif > 0) {
      justSet.add(r.idx);
      justRows.push(r);
    } else {
      poolRows.push(r);
    }
  }

  const rem = new Map<number, number>();
  for (const r of poolRows) rem.set(r.idx, Math.abs(r.dif));

  const alertaLinea = (r: BaseRow): string => {
    const a: string[] = [];
    if (r.p2 !== null && r.p1 !== r.saldo && r.p2 !== r.p1 && r.p2 !== r.saldo) {
      a.push('2do conteo distinto del 1ro y del saldo');
    }
    if (r.saldo === 0 && r.dif > 0) {
      a.push('Sobrante en ubicación sin saldo');
    }
    if (r.defProg === 0 && r.saldo > 0) {
      a.push('Ubicación quedó en 0');
    }
    return a.join('; ');
  };

  const addPlan = (
    r: BaseRow,
    clase: Clasificacion,
    qty: number,
    contra: string,
    accion: string,
    tipo: string,
    ajuste: number,
    valid = '',
    prio: Prioridad = 'Baja'
  ) => {
    plan.push({
      id: 0,
      filaBase: r.filaExcel,
      item: r.item,
      zona: r.zona ?? '',
      ubicacion: r.ubicacion,
      sku: r.sku,
      articulo: r.articulo,
      talla: r.talla,
      div: r.div,
      saldo: r.saldo,
      conteo1: r.p1,
      conteo2: r.p2,
      definitivo: r.defProg,
      difLinea: r.dif,
      clasificacion: clase,
      reasonCode: REASON_CODE_BY_CLASIFICACION[clase],
      qtyCubierta: qty,
      contraparte: contra,
      accion,
      tipoSwiftlog: tipo,
      ajusteSwiftlog: ajuste,
      prioridad: prio,
      validacionPrevia: valid,
      alertas: alertaLinea(r),
      idx: r.idx,
      estado: 'Pendiente',
      responsable: '',
      observaciones: '',
    });
  };

  // a) CAMBIO DE UBICACIÓN: mismo SKU
  const bySku = new Map<string, BaseRow[]>();
  for (const r of poolRows) {
    const arr = bySku.get(r.sku) ?? [];
    arr.push(r);
    bySku.set(r.sku, arr);
  }
  for (const [sku, g] of bySku.entries()) {
    const neg = g.filter((r) => r.dif < 0).map((r) => r.idx);
    const pos = g.filter((r) => r.dif > 0).map((r) => r.idx);
    if (neg.length === 0 || pos.length === 0) continue;

    for (const [n, p, q] of emparejar(neg, pos, rem, rowsByIdx)) {
      const rn = rowsByIdx.get(n)!;
      const rp = rowsByIdx.get(p)!;
      paresCu.push({
        sku,
        articulo: rn.articulo,
        talla: rn.talla,
        div: rn.div,
        ubicacionOrigen: rn.ubicacion,
        filaOrigen: rn.filaExcel,
        ubicacionDestino: rp.ubicacion,
        filaDestino: rp.filaExcel,
        unidadesMover: q,
        mismoPasillo: aisle(rn.ubicacion) === aisle(rp.ubicacion) ? 'Sí' : 'No',
        accion: `Registrar traslado de ${fmtNum(q)} und de ${rn.ubicacion} a ${rp.ubicacion} en Swiftlog (sin ajuste de inventario).`,
      });
      addPlan(
        rn,
        C_CU_NEG,
        -q,
        `${rp.ubicacion} (fila ${rp.filaExcel})`,
        `Trasladar ${fmtNum(q)} und del SKU ${sku} de ${rn.ubicacion} a ${rp.ubicacion}. Es un movimiento: NO ajustar inventario.`,
        'Movimiento de ubicación',
        0,
        '',
        'Baja'
      );
      addPlan(
        rp,
        C_CU_POS,
        q,
        `${rn.ubicacion} (fila ${rn.filaExcel})`,
        `Recibir ${fmtNum(q)} und del SKU ${sku} provenientes de ${rn.ubicacion} (misma operación de traslado). NO ajustar inventario.`,
        'Movimiento de ubicación',
        0,
        '',
        'Baja'
      );
    }
  }

  // b) CRUCE DE TALLA: mismo artículo, distinto SKU
  const byArt = new Map<string, BaseRow[]>();
  for (const r of poolRows) {
    const arr = byArt.get(r.articulo) ?? [];
    arr.push(r);
    byArt.set(r.articulo, arr);
  }
  for (const [art, g] of byArt.entries()) {
    const neg = g.filter((r) => r.dif < 0 && (rem.get(r.idx) ?? 0) > 0).map((r) => r.idx);
    const pos = g.filter((r) => r.dif > 0 && (rem.get(r.idx) ?? 0) > 0).map((r) => r.idx);
    if (neg.length === 0 || pos.length === 0) continue;

    for (const [n, p, q] of emparejar(neg, pos, rem, rowsByIdx)) {
      const sn = rowsByIdx.get(n)!;
      const sp = rowsByIdx.get(p)!;
      paresCr.push({
        articulo: art,
        div: sn.div,
        tallaNeg: sn.talla,
        skuNeg: sn.sku,
        ubicacionNeg: sn.ubicacion,
        filaNeg: sn.filaExcel,
        tallaPos: sp.talla,
        skuPos: sp.sku,
        ubicacionPos: sp.ubicacion,
        filaPos: sp.filaExcel,
        unidadesCruzadas: q,
        accion: `Ajuste -${fmtNum(q)} SKU ${sn.sku} (talla ${sn.talla}) y +${fmtNum(q)} SKU ${sp.sku} (talla ${sp.talla}); neto 0 unidades del artículo ${art}.`,
      });
      addPlan(
        sn,
        C_CR_NEG,
        -q,
        `SKU ${sp.sku} talla ${sp.talla} en ${sp.ubicacion} (fila ${sp.filaExcel})`,
        `Ajuste NEGATIVO de ${fmtNum(q)} und en ${sn.ubicacion} (talla ${sn.talla}), compensado con ajuste POSITIVO en talla ${sp.talla}. Causa probable: talla mal ubicada/despachada. Neto del artículo = 0.`,
        'Cruce de talla (ajuste -)',
        -q,
        '',
        'Media'
      );
      addPlan(
        sp,
        C_CR_POS,
        q,
        `SKU ${sn.sku} talla ${sn.talla} en ${sn.ubicacion} (fila ${sn.filaExcel})`,
        `Ajuste POSITIVO de ${fmtNum(q)} und en ${sp.ubicacion} (talla ${sp.talla}), compensado con el ajuste NEGATIVO de talla ${sn.talla}. Neto del artículo = 0.`,
        'Cruce de talla (ajuste +)',
        q,
        '',
        'Media'
      );
    }
  }

  // c) RESTO: FALTANTE / SOBRANTE
  for (const r of poolRows) {
    const q = rem.get(r.idx) ?? 0;
    if (q <= 0) continue;
    const grande = q >= umbral;
    const d2 = r.p2 !== null && r.p1 !== r.saldo && r.p2 !== r.p1 && r.p2 !== r.saldo;

    if (r.dif < 0) {
      const v: string[] = [];
      if (grande) v.push(`Faltante >= ${umbral}: 3er conteo/auditoría antes de ajustar`);
      if (r.defProg === 0 && r.saldo > 0)
        v.push('Ubicación quedó en 0: confirmar que no fue trasladada ni está en QI/devoluciones');
      if (d2) v.push('1er y 2do conteo no coinciden: 3er conteo');
      addPlan(
        r,
        C_FALT,
        -q,
        '',
        `Buscar ${fmtNum(q)} und del SKU ${r.sku} (ubicaciones contiguas, QI, devoluciones, cross-dock). Si no aparecen: AJUSTE NEGATIVO de ${fmtNum(q)} en ${r.ubicacion}.`,
        'Ajuste negativo',
        -q,
        v.join('; '),
        grande || d2 ? 'Alta' : 'Media'
      );
    } else {
      const v: string[] = [];
      if (grande) v.push(`Sobrante >= ${umbral}: 3er conteo/auditoría antes de ajustar`);
      if (r.saldo === 0)
        v.push('SKU sin saldo en la ubicación: validar recibo/devolución/ubicación mal grabada');
      if (d2) v.push('1er y 2do conteo no coinciden: 3er conteo');
      addPlan(
        r,
        C_SOBR,
        q,
        '',
        `Validar origen de ${fmtNum(q)} und del SKU ${r.sku} en ${r.ubicacion} (recibos, devoluciones, otra ubicación). Si no hay origen: AJUSTE POSITIVO de ${fmtNum(q)}.`,
        'Ajuste positivo',
        q,
        v.join('; '),
        grande || d2 ? 'Alta' : 'Media'
      );
    }
  }

  // d) JUSTIFICADAS
  for (const r of justRows) {
    const q = r.dif;
    if (r.just === 'QI') {
      addPlan(
        r,
        C_QI,
        q,
        'Ubicación QI (no contada)',
        `Sobrante justificado por CAMBIO QI: registrar traslado de ${fmtNum(q)} und desde QI a ${r.ubicacion}. NO ajustar. Adjuntar soporte QI.`,
        'Movimiento de ubicación',
        0,
        '',
        'Baja'
      );
    } else if (r.just === 'CIERRE_Q') {
      addPlan(
        r,
        C_CIERRE_Q,
        q,
        r.justificacionRaw,
        `Unidades justificadas por ${r.justificacionRaw}: NO ajustar. Validar con el documento de cierre que las ${fmtNum(q)} und queden ingresadas; si el cierre ya está contabilizado y no las incluye, ajuste positivo.`,
        'Sin ajuste (justificado)',
        0,
        'Requiere soporte del cierre de Q',
        'Media'
      );
    } else {
      addPlan(
        r,
        C_CICLICO,
        q,
        r.justificacionRaw,
        `Sobrante ya justificado (${r.justificacionRaw}): AJUSTE POSITIVO de ${fmtNum(q)} und en ${r.ubicacion} con soporte del cíclico.`,
        'Ajuste positivo',
        q,
        'Adjuntar soporte del cíclico',
        'Media'
      );
    }

    // ¿hay un faltante del mismo artículo sin cruzar?
    for (const j of poolRows) {
      const remJ = rem.get(j.idx) ?? 0;
      if (j.articulo === r.articulo && j.dif < 0 && remJ > 0) {
        alertas.push({
          codigo: 'POSIBLE_CRUCE_JUSTIFICADO',
          severidad: 'Media',
          ubicacion: j.ubicacion,
          sku: j.sku,
          div: j.div,
          saldo: j.saldo,
          conteo1: j.p1,
          conteo2: j.p2,
          definitivo: j.defProg,
          filaBase: j.filaExcel,
          detalle: `Faltante de ${fmtNum(remJ)} und; el mismo artículo ${r.articulo} tiene un sobrante justificado (${r.justificacionRaw}) de ${fmtNum(q)} und en ${r.ubicacion} (fila ${r.filaExcel}).`,
          accionRecomendada:
            'Confirmar si el sobrante realmente es del cierre/QI; si no, cruzar talla en vez de ajustar el faltante.',
        });
      }
    }
  }

  // Sort Plan_Accion
  const ordenMap = new Map<string, number>(ORDEN_CLASES.map((c, idx) => [c, idx]));
  const prioMap: Record<Prioridad, number> = { Alta: 0, Media: 1, Baja: 2 };
  plan.sort((a, b) => {
    const dp = prioMap[a.prioridad] - prioMap[b.prioridad];
    if (dp !== 0) return dp;
    const dc = (ordenMap.get(a.clasificacion) ?? 99) - (ordenMap.get(b.clasificacion) ?? 99);
    if (dc !== 0) return dc;
    const da = a.articulo.localeCompare(b.articulo);
    if (da !== 0) return da;
    const ds = a.sku.localeCompare(b.sku);
    if (ds !== 0) return ds;
    return a.ubicacion.localeCompare(b.ubicacion);
  });
  plan.forEach((p, idx) => {
    p.id = idx + 1;
  });

  // Alertas de control
  const addBaseAlert = (
    r: BaseRow,
    codigo: CodigoAlerta,
    severidad: 'Crítica' | 'Alta' | 'Media',
    detalle: string,
    accionRecomendada: string
  ) => {
    alertas.push({
      codigo,
      severidad,
      ubicacion: r.ubicacion,
      sku: r.sku,
      div: r.div,
      saldo: r.saldo,
      conteo1: r.p1,
      conteo2: r.p2,
      definitivo: r.defProg,
      filaBase: r.filaExcel,
      detalle,
      accionRecomendada,
    });
  };

  for (const r of rows) {
    if (r.sin2do) {
      const sev = r.p1 >= 100 ? 'Crítica' : 'Alta';
      addBaseAlert(
        r,
        'SIN_2DO_CONTEO',
        sev,
        `1er conteo (${fmtNum(r.p1)}) distinto del saldo (${fmtNum(r.saldo)}) y NO hay 2do conteo: el Excel asume definitivo = 0 y la línea queda como 'Sin Diferencia'.`,
        `Hacer 2do conteo en la ubicación antes de cerrar. Si el 1er conteo es real, hay un sobrante oculto de ${fmtNum(r.p1 - r.saldo)} und.`
      );
    }
    if (r.p1 === r.saldo && r.p2 !== null && r.p2 !== r.p1) {
      addBaseAlert(
        r,
        '2DO_CONTEO_IGNORADO',
        'Alta',
        `El 1er conteo coincide con el saldo (${fmtNum(r.p1)}) pero el 2do conteo dice ${fmtNum(r.p2)}; el Excel ignora el 2do conteo.`,
        'Aclarar cuál conteo es el correcto (3er conteo).'
      );
    }
    if (r.p2 !== null && r.p1 !== r.saldo && r.p2 !== r.p1 && r.p2 !== r.saldo) {
      addBaseAlert(
        r,
        '3ER_CONTEO_RECOMENDADO',
        'Alta',
        `Saldo ${fmtNum(r.saldo)}, 1er conteo ${fmtNum(r.p1)}, 2do conteo ${fmtNum(r.p2)}: los tres valores son distintos.`,
        '3er conteo con supervisor antes de ejecutar el ajuste.'
      );
    }
  }

  // LINEA_DUPLICADA
  const dupMap = new Map<string, BaseRow[]>();
  for (const r of rows) {
    const key = `${r.ubicacion}|||${r.sku}`;
    const arr = dupMap.get(key) ?? [];
    arr.push(r);
    dupMap.set(key, arr);
  }
  for (const g of dupMap.values()) {
    if (g.length > 1) {
      const first = g[0];
      addBaseAlert(
        first,
        'LINEA_DUPLICADA',
        'Media',
        `La combinación ubicación+SKU aparece ${g.length} veces (filas ${g.map((x) => x.filaExcel).join(', ')}) con 1er conteo ${g.map((x) => fmtNum(x.p1)).join(', ')}.`,
        'Consolidar en una sola línea y confirmar el conteo real.'
      );
    }
  }

  // DIFERENCIA_GRANDE
  for (const r of plan) {
    if ((r.clasificacion === C_FALT || r.clasificacion === C_SOBR) && Math.abs(r.qtyCubierta) >= umbral) {
      alertas.push({
        codigo: 'DIFERENCIA_GRANDE',
        severidad: 'Alta',
        ubicacion: r.ubicacion,
        sku: r.sku,
        div: r.div,
        saldo: r.saldo,
        conteo1: r.conteo1,
        conteo2: r.conteo2,
        definitivo: r.definitivo,
        filaBase: r.filaBase,
        detalle: `${r.clasificacion} de ${fmtNum(Math.abs(r.qtyCubierta))} und (umbral ${umbral}).`,
        accionRecomendada: '3er conteo/auditoría antes del ajuste; revisar movimientos recientes del SKU.',
      });
    }
  }

  const sevOrd: Record<'Crítica' | 'Alta' | 'Media', number> = { Crítica: 0, Alta: 1, Media: 2 };
  alertas.sort((a, b) => {
    const ds = sevOrd[a.severidad] - sevOrd[b.severidad];
    if (ds !== 0) return ds;
    const dc = a.codigo.localeCompare(b.codigo);
    if (dc !== 0) return dc;
    return a.filaBase - b.filaBase;
  });

  // Comparativo Manual
  const famProgMap = new Map<number, Set<string>>();
  for (const p of plan) {
    const s = famProgMap.get(p.filaBase) ?? new Set<string>();
    s.add(FAMILIA[p.clasificacion] ?? p.clasificacion);
    famProgMap.set(p.filaBase, s);
  }
  const artJustSet = new Set<string>(justRows.map((r) => r.articulo));
  const comparativo: ComparativoManualRow[] = [];

  for (const r of nov) {
    const fm = familiaManual(r);
    const fp = famProgMap.get(r.filaExcel) ?? new Set<string>();
    const same = fm.size === fp.size && [...fm].every((x) => fp.has(x));
    if (!same) {
      const progStr = [...fp].sort().join(' + ');
      const manUpper = r.reasonCodeManual.toUpperCase();
      let obs = '';
      if (manUpper.includes('CRUCE') && progStr === 'CU') {
        obs =
          'Mismo SKU (misma talla) en 2 ubicaciones: es CAMBIO DE UBICACIÓN, no cruce de talla. El manual generó ajuste -1/+1 que no corresponde.';
      } else if (artJustSet.has(r.articulo)) {
        obs =
          'Hay un sobrante justificado (Cierre de Q/QI) en el mismo artículo: no se usa para cruzar tallas; el faltante queda para revisión (alerta POSIBLE_CRUCE_JUSTIFICADO).';
      } else {
        obs =
          'Mismo artículo con más negativos que positivos (o viceversa): el programa cruza con la ubicación más cercana (mismo pasillo). Las unidades netas son iguales.';
      }
      comparativo.push({
        filaBase: r.filaExcel,
        ubicacion: r.ubicacion,
        sku: r.sku,
        talla: r.talla,
        difLinea: r.dif,
        reasonCodeManual: r.reasonCodeManual || '—',
        clasificacionPrograma: progStr,
        observacion: obs,
      });
    }
  }

  // Resumen por clase
  const resumenClases: ResumenClase[] = ORDEN_CLASES.map((cl) => {
    const subset = plan.filter((p) => p.clasificacion === cl);
    const unidPos = subset.filter((p) => p.qtyCubierta > 0).reduce((s, p) => s + p.qtyCubierta, 0);
    const unidNeg = subset.filter((p) => p.qtyCubierta < 0).reduce((s, p) => s + p.qtyCubierta, 0);
    const neto = unidPos + unidNeg;
    const ajusteSwiftlog = subset.reduce((s, p) => s + p.ajusteSwiftlog, 0);
    const mv = cl in tablaManual ? tablaManual[cl] : null;
    return {
      clasificacion: cl,
      lineas: subset.length,
      unidPos,
      unidNeg,
      neto,
      ajusteSwiftlog,
      manualTabla: mv,
      difVsManual: mv === null ? null : Math.abs(neto) - mv,
    };
  });

  // Totales
  const lineasTotales = rows.length;
  const saldoSwiftlog = rows.reduce((s, r) => s + r.saldo, 0);
  const definitivoFisico = rows.reduce((s, r) => s + r.defProg, 0);
  const diferenciaNeta = definitivoFisico - saldoSwiftlog;
  const lineasConNovedad = nov.length;
  const lineasSinDiferencia = Math.max(0, lineasTotales - lineasConNovedad);
  const unidadesSinDiferencia = rows
    .filter((r) => r.dif === 0)
    .reduce((s, r) => s + r.saldo, 0);
  const porcentajeNovedad = lineasTotales === 0 ? 0 : lineasConNovedad / lineasTotales;
  const netoPlanAccion = resumenClases.reduce((s, c) => s + c.neto, 0);
  const ajusteNetoPrograma = resumenClases.reduce((s, c) => s + c.ajusteSwiftlog, 0);
  const ajusteNetoManual =
    ajusteManualOverride !== undefined
      ? ajusteManualOverride
      : rows.reduce((s, r) => s + r.qtyAjustarManual, 0);

  const resumenReasonCodes = buildResumenReasonCodes(
    plan,
    lineasTotales,
    lineasConNovedad,
    unidadesSinDiferencia
  );

  const byClaseMap = new Map(resumenClases.map((c) => [c.clasificacion, c]));
  const cuadraCruces =
    (byClaseMap.get(C_CR_NEG)?.neto ?? 0) + (byClaseMap.get(C_CR_POS)?.neto ?? 0) === 0;
  const cuadraTraslados =
    (byClaseMap.get(C_CU_NEG)?.neto ?? 0) + (byClaseMap.get(C_CU_POS)?.neto ?? 0) === 0;

  const hasTabla = Object.keys(tablaManual).length > 0;
  const netoManualTabla = hasTabla
    ? -(tablaManual[C_CU_NEG] ?? 0) +
      (tablaManual[C_CU_POS] ?? 0) +
      (tablaManual[C_QI] ?? 0) -
      (tablaManual[C_CR_NEG] ?? 0) +
      (tablaManual[C_CR_POS] ?? 0) +
      (tablaManual[C_CIERRE_Q] ?? 0) -
      (tablaManual[C_FALT] ?? 0) +
      (tablaManual[C_SOBR] ?? 0)
    : null;

  const resumenAlertasDefs: Array<{ codigo: CodigoAlerta; desc: string }> = [
    {
      codigo: 'SIN_2DO_CONTEO',
      desc: "1er conteo ≠ saldo y sin 2do conteo: el Excel lo da como 'Sin Diferencia'",
    },
    {
      codigo: '3ER_CONTEO_RECOMENDADO',
      desc: 'Saldo, 1er y 2do conteo todos distintos',
    },
    {
      codigo: '2DO_CONTEO_IGNORADO',
      desc: '1er conteo = saldo pero el 2do conteo difiere',
    },
    {
      codigo: 'DIFERENCIA_GRANDE',
      desc: `Faltante/sobrante >= ${umbral} und`,
    },
    {
      codigo: 'LINEA_DUPLICADA',
      desc: 'Misma ubicación + SKU repetida',
    },
    {
      codigo: 'POSIBLE_CRUCE_JUSTIFICADO',
      desc: 'Faltante con sobrante justificado en el mismo artículo',
    },
  ];

  const resumenAlertas: ResumenAlerta[] = resumenAlertasDefs.map(({ codigo, desc }) => {
    const list = alertas.filter((a) => a.codigo === codigo);
    return {
      codigo,
      casos: list.length,
      unidadesEnJuego:
        codigo === 'SIN_2DO_CONTEO' ? list.reduce((s, a) => s + a.conteo1, 0) : null,
      descripcion: desc,
    };
  });

  return {
    meta: {
      sourceName,
      isSnapshot,
      sheetName,
      headerRow,
      umbral,
      generatedAt: new Date().toISOString(),
    },
    totales: {
      lineasTotales,
      lineasSinDiferencia,
      unidadesSinDiferencia,
      saldoSwiftlog,
      definitivoFisico,
      diferenciaNeta,
      lineasConNovedad,
      porcentajeNovedad,
      netoPlanAccion,
      cuadraTotal: netoPlanAccion === diferenciaNeta,
      cuadraCruces,
      cuadraTraslados,
      netoManualTabla,
      difManualVsReal: netoManualTabla === null ? null : netoManualTabla - diferenciaNeta,
      ajusteNetoPrograma,
      ajusteNetoManual,
      difAjusteProgVsManual: ajusteNetoPrograma - ajusteNetoManual,
    },
    resumenClases,
    resumenReasonCodes,
    resumenAlertas,
    plan,
    cambiosUbicacion: paresCu,
    crucesTalla: paresCr,
    alertas,
    comparativo,
    tablaManual,
    avisos,
  };
}

function extractColumnIndices(headerRowRaw: unknown[]) {
  const colIndex = new Map<string, number>();
  headerRowRaw.forEach((cell, idx) => {
    if (cell !== null && cell !== undefined) {
      colIndex.set(normalizeHeader(String(cell)), idx);
    }
  });

  const findCol = (...candidates: string[]): number => {
    for (const cand of candidates) {
      const idx = colIndex.get(normalizeHeader(cand));
      if (idx !== undefined) return idx;
    }
    return -1;
  };

  return {
    cSku: findCol('Sku', 'SKU'),
    cUbic: findCol('Ubicación', 'Ubicacion'),
    cTalla: findCol('Talla'),
    cDiv: findCol('DIV', 'Div'),
    cItem: findCol('Item'),
    cZona: findCol('Zona'),
    cArt: findCol('Articulo', 'Artículo'),
    cSaldo: findCol('Saldos Swiftlog', 'Saldo Swiftlog', 'Saldo'),
    cP1: findCol('Primer Conteo', '1er Conteo'),
    cP2: findCol('Segundo Conteo', '2do Conteo'),
    cDifEstado: findCol('Diferencia'),
    cJust: findCol('Justificación', 'Justificacion'),
    cReason: findCol('Reason Code', 'ReasonCode'),
    cQtyAj: findCol('Qty Ajustar', 'QtyAjustar'),
    cDifDef: findCol('Diferencia Definitiva'),
  };
}

export function parsearExcelYConciliar(
  buffer: ArrayBuffer,
  fileName: string,
  options: { hoja: string; filaEncabezado: number; umbral: number; autoDetect?: boolean }
): { rows: BaseRow[]; tablaManual: Record<string, number>; result: ConciliacionResult; availableSheets: string[] } {
  const wb = XLSX.read(buffer, { type: 'array' });
  const availableSheets = wb.SheetNames;

  const trySheet = (sName: string, preferredHeaderRow: number) => {
    const ws = wb.Sheets[sName];
    if (!ws) return null;
    const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null });
    const tryOrder: number[] = [];
    const prefIdx = Math.max(0, preferredHeaderRow - 1);
    if (prefIdx < rawMatrix.length) tryOrder.push(prefIdx);
    for (let i = 0; i < Math.min(15, rawMatrix.length); i++) {
      if (i !== prefIdx) tryOrder.push(i);
    }
    for (const idx of tryOrder) {
      const cols = extractColumnIndices(rawMatrix[idx] ?? []);
      if (cols.cSku !== -1 && cols.cUbic !== -1 && cols.cSaldo !== -1 && cols.cP1 !== -1) {
        return { sheet: sName, rawMatrix, headerIdx: idx, cols };
      }
      if (options.autoDetect === false && idx === prefIdx) break;
    }
    return null;
  };

  const preferredSheet =
    availableSheets.find((s) => s.trim().toLowerCase() === options.hoja.trim().toLowerCase()) ??
    availableSheets[0];

  let detected = trySheet(preferredSheet, options.filaEncabezado);
  if (!detected && options.autoDetect !== false) {
    for (const sName of availableSheets) {
      if (sName === preferredSheet) continue;
      detected = trySheet(sName, 1);
      if (detected) break;
    }
  }

  if (!detected) {
    throw new Error(
      `No se encontraron las columnas requeridas (Sku, Ubicación, Saldos Swiftlog, Primer Conteo) en "${preferredSheet}".`
    );
  }

  const { sheet: targetSheet, rawMatrix, headerIdx, cols } = detected;
  const detectedHeaderRow = headerIdx + 1;

  const rows: BaseRow[] = [];
  let difExcelMismatch = 0;

  for (let i = headerIdx + 1; i < rawMatrix.length; i++) {
    const r = rawMatrix[i];
    if (!r) continue;
    const skuRaw = r[cols.cSku];
    if (skuRaw === null || skuRaw === undefined || String(skuRaw).trim() === '') continue;

    const sku = String(skuRaw).trim();
    const ubicacion = cols.cUbic >= 0 && r[cols.cUbic] !== null ? String(r[cols.cUbic]).trim() : '';
    const talla = cols.cTalla >= 0 && r[cols.cTalla] !== null ? String(r[cols.cTalla]).trim() : '';
    const div = cols.cDiv >= 0 && r[cols.cDiv] !== null ? String(r[cols.cDiv]).trim() : '';
    const item = cols.cItem >= 0 && r[cols.cItem] !== null ? String(r[cols.cItem]).trim() : '';
    const zona = cols.cZona >= 0 && r[cols.cZona] !== null ? String(r[cols.cZona]).trim() : '';
    const artRaw = cols.cArt >= 0 && r[cols.cArt] !== null ? String(r[cols.cArt]).trim() : '';
    const articulo = artRaw || sku.slice(0, 6);

    const saldo = toNum(r[cols.cSaldo], 0);
    const p1 = toNum(r[cols.cP1], 0);
    const p2 = cols.cP2 >= 0 ? toNullableNum(r[cols.cP2]) : null;
    const diferenciaEstado =
      cols.cDifEstado >= 0 && r[cols.cDifEstado] !== null ? String(r[cols.cDifEstado]).trim() : '';
    const ok1 = p1 === saldo;
    const defProg = ok1 ? p1 : p2 ?? 0;
    const sin2do = !ok1 && p2 === null;
    const dif = defProg - saldo;

    const justRaw = cols.cJust >= 0 && r[cols.cJust] !== null ? String(r[cols.cJust]).trim() : '';
    const justUpper = justRaw.toUpperCase();
    let just: '' | 'QI' | 'CIERRE_Q' | 'CICLICO' = '';
    if (justUpper.includes('QI')) just = 'QI';
    if (justUpper.includes('CIERRE')) just = 'CIERRE_Q';
    if (justUpper.includes('CICLIC') || justUpper.includes('CÍCLIC')) just = 'CICLICO';

    const reasonCodeManual =
      cols.cReason >= 0 && r[cols.cReason] !== null ? String(r[cols.cReason]).trim() : '';
    const qtyAjustarManual = cols.cQtyAj >= 0 ? toNum(r[cols.cQtyAj], 0) : 0;

    if (cols.cDifDef >= 0) {
      const difExcel = toNum(r[cols.cDifDef], 0);
      if (difExcel !== dif) difExcelMismatch++;
    }

    rows.push({
      idx: rows.length,
      filaExcel: i + 1,
      item,
      zona,
      ubicacion,
      sku,
      articulo,
      talla,
      div,
      saldo,
      p1,
      p2,
      diferenciaEstado,
      defProg,
      sin2do,
      dif,
      justificacionRaw: justRaw,
      just,
      reasonCodeManual,
      qtyAjustarManual,
    });
  }

  // Leer hoja "Tabla" si existe
  const tablaManual: Record<string, number> = {};
  const tablaSheetName = availableSheets.find((s) => s.trim().toLowerCase() === 'tabla');
  if (tablaSheetName) {
    const wt = wb.Sheets[tablaSheetName];
    const tRows = XLSX.utils.sheet_to_json<unknown[]>(wt, { header: 1, defval: null });
    for (const tr of tRows) {
      if (!tr || tr.length < 3) continue;
      const nom = tr[1] !== null && tr[1] !== undefined ? String(tr[1]).trim() : '';
      if ((ORDEN_CLASES as readonly string[]).includes(nom) && tr[2] !== null && tr[2] !== '') {
        const val = toNullableNum(tr[2]);
        if (val !== null) tablaManual[nom] = val;
      }
    }
  }

  const avisos: string[] = [];
  if (difExcelMismatch > 0) {
    avisos.push(
      `${difExcelMismatch} líneas tienen 'Diferencia Definitiva' en el Excel distinta de la recalculada.`
    );
  }

  const result = ejecutarConciliacion(rows, {
    umbral: options.umbral,
    tablaManual,
    sourceName: fileName,
    isSnapshot: false,
    sheetName: targetSheet,
    headerRow: detectedHeaderRow,
    avisos,
  });

  return { rows, tablaManual, result, availableSheets };
}
