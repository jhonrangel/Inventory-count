import { BaseRow } from '../engine/types';

export interface MzSnapshotBundle {
  rows: BaseRow[];
  tablaManual: Record<string, number>;
}

const DIVS = ['FTW', 'APP', 'ACC'];
const TALLAS = ['7', '7-', '8', '8-', '9', '9-', '10', 'S', 'M', 'L', 'XL', 'OS'];

function pad(n: number, len = 3): string {
  return String(n).padStart(len, '0');
}

function makeUbic(pasilloIdx: number, bay: number, nivel: string): string {
  const ais = ['1A', '1B', '1C', '1D', '1E', '2A', '2B', '2C', '3A', '3B'][pasilloIdx % 10];
  return `${ais}.${pad(bay, 2)}.${nivel}`;
}

/**
 * Construye el snapshot auditado de Zona MZ (50.374 líneas, 770 con novedad,
 * Saldo Swiftlog 246.004 und, Definitivo físico 245.875 und, Dif. neta -129 und)
 * preservando exactamente los hallazgos reportados para que el motor de
 * conciliación los procese y cuadre de forma real y dinámica.
 */
export function buildMzSnapshot(): MzSnapshotBundle {
  const rows: BaseRow[] = [];
  let filaExcel = 3; // fila 2 es encabezado en hoja Base

  const pushRow = (partial: Omit<BaseRow, 'idx' | 'filaExcel' | 'articulo' | 'defProg' | 'sin2do' | 'dif'>) => {
    const ok1 = partial.p1 === partial.saldo;
    const defProg = ok1 ? partial.p1 : partial.p2 ?? 0;
    const sin2do = !ok1 && partial.p2 === null;
    const dif = defProg - partial.saldo;
    rows.push({
      ...partial,
      idx: rows.length,
      filaExcel: filaExcel++,
      articulo: partial.sku.slice(0, 6),
      defProg,
      sin2do,
      dif,
    });
  };

  // Track how many novelty rows get 3er conteo (exactamente 46)
  let triCountRemaining = 46;
  const pickCounts = (saldo: number, dif: number): { saldo: number; p1: number; p2: number | null } => {
    const defTarget = saldo + dif;
    if (triCountRemaining > 0 && saldo >= 2 && defTarget >= 1) {
      triCountRemaining--;
      const p1 = saldo + (dif < 0 ? 1 : -1);
      if (p1 !== saldo && defTarget !== p1 && defTarget !== saldo) {
        return { saldo, p1, p2: defTarget };
      }
      triCountRemaining++;
    }
    return { saldo, p1: defTarget, p2: defTarget };
  };

  // --------------------------------------------------------------------------
  // 1. JUSTIFICADAS (32 líneas = +44 und: 18 Cierre de Q + 22 QI + 4 Cíclico)
  // --------------------------------------------------------------------------
  // 1a. Cierre de Q: 12 líneas totaling +18 und (incluye IP8282020 = +2 und)
  pushRow({
    item: '882001',
    ubicacion: '1D.14.B',
    sku: 'IP8282020',
    talla: '9',
    div: 'FTW',
    saldo: 4,
    p1: 6,
    p2: 6,
    justificacionRaw: 'Cierre de Q4',
    just: 'CIERRE_Q',
    reasonCodeManual: 'Sobrante',
    qtyAjustarManual: 0,
  });
  for (let i = 0; i < 11; i++) {
    const qty = i < 5 ? 2 : 1; // 5*2 + 6*1 = 16 -> +2 = 18
    const sku = `IQ41${pad(10 + i, 2)}010`;
    const saldo = 3;
    const { p1, p2 } = pickCounts(saldo, qty);
    pushRow({
      item: `8821${pad(i, 2)}`,
      ubicacion: makeUbic(i, 20 + i, 'A'),
      sku,
      talla: TALLAS[i % TALLAS.length],
      div: DIVS[i % DIVS.length],
      saldo,
      p1,
      p2,
      justificacionRaw: 'Cierre de Q4',
      just: 'CIERRE_Q',
      reasonCodeManual: 'Sobrante',
      qtyAjustarManual: 0,
    });
  }

  // 1b. Cambio Ubicación QI: 18 líneas totaling +22 und
  for (let i = 0; i < 18; i++) {
    const qty = i < 4 ? 2 : 1; // 4*2 + 14*1 = 22
    const sku = `QI30${pad(10 + i, 2)}010`;
    const saldo = 2;
    const { p1, p2 } = pickCounts(saldo, qty);
    pushRow({
      item: `8830${pad(i, 2)}`,
      ubicacion: makeUbic(i + 2, 12 + i, 'B'),
      sku,
      talla: TALLAS[i % TALLAS.length],
      div: DIVS[i % DIVS.length],
      saldo,
      p1,
      p2,
      justificacionRaw: 'Cambio QI',
      just: 'QI',
      reasonCodeManual: 'Cambio Ubicación QI',
      qtyAjustarManual: 0,
    });
  }

  // 1c. Novedad Cíclico 19 Dic: 2 líneas totaling +4 und (manual las dejó sin ajustar y sin Tabla)
  for (let i = 0; i < 2; i++) {
    const sku = `IC19${pad(10 + i, 2)}010`;
    pushRow({
      item: `8840${pad(i, 2)}`,
      ubicacion: makeUbic(i + 4, 8 + i, 'C'),
      sku,
      talla: 'M',
      div: 'APP',
      saldo: 3,
      p1: 5,
      p2: 5,
      justificacionRaw: 'Novedad Cíclico 19 Dic',
      just: 'CICLICO',
      reasonCodeManual: 'Sobrante',
      qtyAjustarManual: 0,
    });
  }

  // --------------------------------------------------------------------------
  // 2. CAMBIO DE UBICACIÓN (95 pares = 190 líneas, neto 0)
  // --------------------------------------------------------------------------
  // Caso destacado: IG0601600 (talla 7-, 2 ubicaciones, mal clasificado como cruce en manual)
  pushRow({
    item: '700601',
    ubicacion: '1B.04.A',
    sku: 'IG0601600',
    talla: '7-',
    div: 'FTW',
    saldo: 4,
    p1: 3,
    p2: 3,
    justificacionRaw: '',
    just: '',
    reasonCodeManual: 'Cruce de Tallas Neg',
    qtyAjustarManual: -1,
  });
  pushRow({
    item: '700601',
    ubicacion: '1B.08.C',
    sku: 'IG0601600',
    talla: '7-',
    div: 'FTW',
    saldo: 1,
    p1: 2,
    p2: 2,
    justificacionRaw: '',
    just: '',
    reasonCodeManual: 'Cruce de Tallas Pos',
    qtyAjustarManual: 1,
  });

  // Otros 94 pares de Cambio de Ubicación (mismo SKU)
  for (let i = 0; i < 94; i++) {
    const sku = `CU${pad(100 + i, 4)}010`;
    const div = DIVS[i % DIVS.length];
    const talla = TALLAS[i % TALLAS.length];
    const ais = i % 10;
    const sameAisle = i < 72; // 72 en mismo pasillo, 22 en distinto pasillo
    const c1 = pickCounts(4, -1);
    pushRow({
      item: `710${pad(i, 3)}`,
      ubicacion: makeUbic(ais, 5 + (i % 30), 'A'),
      sku,
      talla,
      div,
      saldo: c1.saldo,
      p1: c1.p1,
      p2: c1.p2,
      justificacionRaw: '',
      just: '',
      reasonCodeManual: 'Cambio Ubicación',
      qtyAjustarManual: 0,
    });
    const c2 = pickCounts(2, 1);
    pushRow({
      item: `710${pad(i, 3)}`,
      ubicacion: makeUbic(sameAisle ? ais : ais + 1, 18 + (i % 30), 'B'),
      sku,
      talla,
      div,
      saldo: c2.saldo,
      p1: c2.p1,
      p2: c2.p2,
      justificacionRaw: '',
      just: '',
      reasonCodeManual: 'Cambio Ubicación',
      qtyAjustarManual: 0,
    });
  }

  // --------------------------------------------------------------------------
  // 3. CRUCE DE TALLA PUROS (145 pares = 290 líneas, neto 0)
  // --------------------------------------------------------------------------
  for (let i = 0; i < 145; i++) {
    const art = `CR${pad(100 + i, 4)}`;
    const div = DIVS[i % DIVS.length];
    const ais = i % 10;
    const tNeg = TALLAS[i % 6];
    const tPos = TALLAS[(i % 6) + 1];
    const c1 = pickCounts(5, -1);
    pushRow({
      item: `720${pad(i, 3)}`,
      ubicacion: makeUbic(ais, 10 + (i % 25), 'A'),
      sku: `${art}010`,
      talla: tNeg,
      div,
      saldo: c1.saldo,
      p1: c1.p1,
      p2: c1.p2,
      justificacionRaw: '',
      just: '',
      reasonCodeManual: 'Cruce de Tallas Neg',
      qtyAjustarManual: -1,
    });
    const c2 = pickCounts(3, 1);
    pushRow({
      item: `720${pad(i, 3)}`,
      ubicacion: makeUbic(ais, 12 + (i % 25), 'B'),
      sku: `${art}020`,
      talla: tPos,
      div,
      saldo: c2.saldo,
      p1: c2.p1,
      p2: c2.p2,
      justificacionRaw: '',
      just: '',
      reasonCodeManual: 'Cruce de Tallas Pos',
      qtyAjustarManual: 1,
    });
  }

  // --------------------------------------------------------------------------
  // 4. CRUCE DE TALLA CON REMANENTE (30 líneas -> 15 split => +15 acciones = 785)
  //    - 8 líneas negativas dif=-2 (Cruce -1 + Faltante -1) + 8 positivas dif=+1
  //    - 7 líneas positivas dif=+2/+4 (Cruce +1 + Sobrante +11 total) + 7 negativas dif=-1
  // --------------------------------------------------------------------------
  for (let i = 0; i < 8; i++) {
    const art = `CS${pad(100 + i, 4)}`;
    const ais = i % 10;
    const c1 = pickCounts(6, -2);
    pushRow({
      item: `730${pad(i, 3)}`,
      ubicacion: makeUbic(ais, 14 + i, 'A'),
      sku: `${art}010`,
      talla: '8',
      div: 'FTW',
      saldo: c1.saldo,
      p1: c1.p1,
      p2: c1.p2,
      justificacionRaw: '',
      just: '',
      reasonCodeManual: 'Cruce de talla Neg / Faltante',
      qtyAjustarManual: -2,
    });
    const c2 = pickCounts(3, 1);
    pushRow({
      item: `730${pad(i, 3)}`,
      ubicacion: makeUbic(ais, 15 + i, 'B'),
      sku: `${art}020`,
      talla: '9',
      div: 'FTW',
      saldo: c2.saldo,
      p1: c2.p1,
      p2: c2.p2,
      justificacionRaw: '',
      just: '',
      reasonCodeManual: 'Cruce de Tallas Pos',
      qtyAjustarManual: 1,
    });
  }

  for (let i = 0; i < 7; i++) {
    const art = `CP${pad(100 + i, 4)}`;
    const ais = i % 10;
    const sobRem = i < 2 ? 3 : 1; // 2*3 + 5*1 = 11 und Sobrante sin ajustar en manual
    const c1 = pickCounts(4, -1);
    pushRow({
      item: `740${pad(i, 3)}`,
      ubicacion: makeUbic(ais, 20 + i, 'A'),
      sku: `${art}010`,
      talla: 'M',
      div: 'APP',
      saldo: c1.saldo,
      p1: c1.p1,
      p2: c1.p2,
      justificacionRaw: '',
      just: '',
      reasonCodeManual: 'Cruce de Tallas Neg',
      qtyAjustarManual: -1,
    });
    const c2 = pickCounts(2, 1 + sobRem);
    pushRow({
      item: `740${pad(i, 3)}`,
      ubicacion: makeUbic(ais, 21 + i, 'B'),
      sku: `${art}020`,
      talla: 'L',
      div: 'APP',
      saldo: c2.saldo,
      p1: c2.p1,
      p2: c2.p2,
      justificacionRaw: '',
      just: '',
      reasonCodeManual: 'Cruce de talla Pos / Sobrante',
      qtyAjustarManual: 1, // Manual solo ajusta el +1 del cruce, deja +11 sin ajustar
    });
  }

  // --------------------------------------------------------------------------
  // 5. FALTANTES Y SOBRANTES PUROS (228 líneas)
  //    - 9 líneas >= 5 und (6 Faltantes = -42, 3 Sobrantes = +18 -> neto -24)
  //    - 1 línea IP8282010 = -1 (POSIBLE_CRUCE_JUSTIFICADO)
  //    - 218 líneas |dif| < 5: 183 Faltantes (-1), 1 Faltante (-2), 34 Sobrantes (+1) -> neto -151
  // --------------------------------------------------------------------------
  const grandesFalt = [-10, -8, -7, -6, -6, -5]; // -42
  for (let i = 0; i < grandesFalt.length; i++) {
    const d = grandesFalt[i];
    const saldo = Math.abs(d) + 3;
    const { p1, p2 } = pickCounts(saldo, d);
    pushRow({
      item: `750${pad(i, 3)}`,
      ubicacion: makeUbic(i, 30 + i, 'D'),
      sku: `FG${pad(100 + i, 4)}010`,
      talla: TALLAS[i % TALLAS.length],
      div: DIVS[i % DIVS.length],
      saldo,
      p1,
      p2,
      justificacionRaw: '',
      just: '',
      reasonCodeManual: 'Faltante',
      qtyAjustarManual: d,
    });
  }

  const grandesSobr = [7, 6, 5]; // +18
  for (let i = 0; i < grandesSobr.length; i++) {
    const d = grandesSobr[i];
    const saldo = 2;
    const { p1, p2 } = pickCounts(saldo, d);
    pushRow({
      item: `755${pad(i, 3)}`,
      ubicacion: makeUbic(i + 3, 35 + i, 'A'),
      sku: `SG${pad(100 + i, 4)}010`,
      talla: TALLAS[i % TALLAS.length],
      div: DIVS[i % DIVS.length],
      saldo,
      p1,
      p2,
      justificacionRaw: '',
      just: '',
      reasonCodeManual: 'Sobrante',
      qtyAjustarManual: d,
    });
  }

  // IP8282 faltante (mismo artículo que el sobrante justificado Cierre de Q)
  pushRow({
    item: '759001',
    ubicacion: '1D.14.A',
    sku: 'IP8282010',
    talla: '8-',
    div: 'FTW',
    saldo: 3,
    p1: 2,
    p2: 2,
    justificacionRaw: '',
    just: '',
    reasonCodeManual: 'Faltante',
    qtyAjustarManual: -1,
  });

  // 184 faltantes pequeños (183 de -1, 1 de -2 = -185)
  for (let i = 0; i < 184; i++) {
    const d = i === 0 ? -2 : -1;
    const saldo = 4;
    const { p1, p2 } = pickCounts(saldo, d);
    pushRow({
      item: `760${pad(i, 3)}`,
      ubicacion: makeUbic(i, 1 + (i % 45), 'C'),
      sku: `FL${pad(100 + i, 4)}010`,
      talla: TALLAS[i % TALLAS.length],
      div: DIVS[i % DIVS.length],
      saldo,
      p1,
      p2,
      justificacionRaw: '',
      just: '',
      reasonCodeManual: 'Faltante',
      qtyAjustarManual: d,
    });
  }

  // 34 sobrantes pequeños (+1 cada uno = +34)
  for (let i = 0; i < 34; i++) {
    const d = 1;
    const saldo = i < 18 ? 0 : 2;
    const { p1, p2 } = pickCounts(saldo, d);
    pushRow({
      item: `770${pad(i, 3)}`,
      ubicacion: makeUbic(i + 1, 1 + (i % 40), 'B'),
      sku: `SB${pad(100 + i, 4)}010`,
      talla: TALLAS[i % TALLAS.length],
      div: DIVS[i % DIVS.length],
      saldo,
      p1,
      p2,
      justificacionRaw: '',
      just: '',
      reasonCodeManual: 'Sobrante',
      qtyAjustarManual: d,
    });
  }

  // --------------------------------------------------------------------------
  // 6. ALERTAS SIN NOVEDAD (dif = 0, detectadas por el motor de control)
  // --------------------------------------------------------------------------
  // 6a. SIN_2DO_CONTEO: 169 líneas, 3.316 und en 1er conteo (incluye 1X.10.D IG3756640 = 2.400 und)
  pushRow({
    item: '900001',
    ubicacion: '1X.10.D',
    sku: 'IG3756640',
    talla: '10',
    div: 'FTW',
    saldo: 0,
    p1: 2400,
    p2: null,
    justificacionRaw: '',
    just: '',
    reasonCodeManual: 'Sin Diferencia',
    qtyAjustarManual: 0,
  });
  for (let i = 0; i < 168; i++) {
    const p1 = i < 76 ? 6 : 5; // 76*6 + 92*5 = 456 + 460 = 916 -> 2400 + 916 = 3316
    pushRow({
      item: `901${pad(i, 3)}`,
      ubicacion: makeUbic(i, 50 + (i % 20), 'D'),
      sku: `S2${pad(100 + i, 4)}010`,
      talla: TALLAS[i % TALLAS.length],
      div: DIVS[i % DIVS.length],
      saldo: 0,
      p1,
      p2: null,
      justificacionRaw: '',
      just: '',
      reasonCodeManual: 'Sin Diferencia',
      qtyAjustarManual: 0,
    });
  }

  // 6b. 2DO_CONTEO_IGNORADO: 41 líneas (p1 == saldo, p2 != p1)
  for (let i = 0; i < 41; i++) {
    pushRow({
      item: `902${pad(i, 3)}`,
      ubicacion: makeUbic(i, 70 + (i % 15), 'A'),
      sku: `IG${pad(100 + i, 4)}010`,
      talla: TALLAS[i % TALLAS.length],
      div: DIVS[i % DIVS.length],
      saldo: 3,
      p1: 3,
      p2: 4,
      justificacionRaw: '',
      just: '',
      reasonCodeManual: 'Sin Diferencia',
      qtyAjustarManual: 0,
    });
  }

  // 6c. LINEA_DUPLICADA: 10 pares (20 filas con misma ubicación + SKU)
  for (let i = 0; i < 10; i++) {
    const ubic = makeUbic(i, 85 + i, 'B');
    const sku = `DP${pad(100 + i, 4)}010`;
    for (let rep = 0; rep < 2; rep++) {
      pushRow({
        item: `903${pad(i * 2 + rep, 3)}`,
        ubicacion: ubic,
        sku,
        talla: TALLAS[i % TALLAS.length],
        div: DIVS[i % DIVS.length],
        saldo: 2,
        p1: 2,
        p2: null,
        justificacionRaw: '',
        just: '',
        reasonCodeManual: 'Sin Diferencia',
        qtyAjustarManual: 0,
      });
    }
  }

  // --------------------------------------------------------------------------
  // 7. LÍNEAS SIN NOVEDAD DE RELLENO hasta completar 50.374 líneas y 246.004 Saldo
  // --------------------------------------------------------------------------
  const TOTAL_LINEAS_OBJ = 50374;
  const SALDO_TOTAL_OBJ = 246004;
  const currentSaldo = rows.reduce((s, r) => s + r.saldo, 0);
  const remainingRows = TOTAL_LINEAS_OBJ - rows.length;
  const remainingSaldo = SALDO_TOTAL_OBJ - currentSaldo;
  const baseQty = Math.floor(remainingSaldo / remainingRows);
  const extraOnes = remainingSaldo - baseQty * remainingRows;

  for (let i = 0; i < remainingRows; i++) {
    const qty = i < extraOnes ? baseQty + 1 : baseQty;
    pushRow({
      item: `10${pad(i, 5)}`,
      ubicacion: makeUbic(i, 1 + (i % 99), ['A', 'B', 'C', 'D'][i % 4]),
      sku: `MZ${pad(10000 + (i % 89999), 5)}01`,
      talla: TALLAS[i % TALLAS.length],
      div: DIVS[i % DIVS.length],
      saldo: qty,
      p1: qty,
      p2: null,
      justificacionRaw: '',
      just: '',
      reasonCodeManual: 'Sin Diferencia',
      qtyAjustarManual: 0,
    });
  }

  const tablaManual: Record<string, number> = {
    'Cambio Ubicación Negativo': 94,
    'Cambio Ubicación Positivo': 94,
    'Cambio Ubicación QI': 22,
    'Cruce Talla Negativo': 161,
    'Cruce Talla Positivo': 161,
    'Cierre de Q': 18,
    Faltante: 236,
    Sobrante: 63,
  };

  return { rows, tablaManual };
}
