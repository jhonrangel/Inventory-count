import ExcelJS from 'exceljs';
import {
  BaseRow,
  C_CIERRE_Q,
  C_CR_NEG,
  C_CR_POS,
  C_CU_NEG,
  C_CU_POS,
  C_FALT,
  C_QI,
  C_SOBR,
  ConciliacionResult,
  ConteoProgramadoRecord,
  ORDEN_CLASES,
} from './types';
import { buildResumenReasonCodes, getPlanRowReasonCode } from './conciliador';

const FONT_NAME = 'Arial';
const COLOR_HDR_BG = '1F3864';
const COLOR_SEC_BG = 'D9E1F2';
const COLOR_BORDER = 'BFBFBF';

const thinBorder: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: COLOR_BORDER } },
  left: { style: 'thin', color: { argb: COLOR_BORDER } },
  bottom: { style: 'thin', color: { argb: COLOR_BORDER } },
  right: { style: 'thin', color: { argb: COLOR_BORDER } },
};

function colLetter(colIdx1Based: number): string {
  let n = colIdx1Based;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function writeStyledTable(
  ws: ExcelJS.Worksheet,
  headers: string[],
  rows: Array<Array<string | number | null>>,
  widths: Record<string, number>,
  wrapCols: Set<string>,
  fila0 = 1
) {
  const headerRow = ws.getRow(fila0);
  headerRow.height = 32;
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_HDR_BG } };
    cell.border = thinBorder;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });

  rows.forEach((r, rIdx) => {
    const row = ws.getRow(fila0 + 1 + rIdx);
    r.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = v;
      cell.font = { name: FONT_NAME, size: 10 };
      cell.border = thinBorder;
      if (wrapCols.has(headers[cIdx])) {
        cell.alignment = { wrapText: true, vertical: 'top' };
      }
      if (typeof v === 'number' && Number.isInteger(v)) {
        cell.numFmt = '#,##0;-#,##0;0';
      }
    });
  });

  headers.forEach((h, idx) => {
    ws.getColumn(idx + 1).width = widths[h] ?? Math.max(10, Math.min(h.length + 3, 22));
  });

  ws.views = [{ state: 'frozen', ySplit: fila0 }];
  if (rows.length > 0) {
    ws.autoFilter = `A${fila0}:${colLetter(headers.length)}${fila0 + rows.length}`;
  }
}

export async function exportarPlanExcel(result: ConciliacionResult): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Conciliador de Inventario Swiftlog';
  wb.created = new Date();

  // -------------------------------------------------------------------------
  // 1. Resumen (primera hoja)
  // -------------------------------------------------------------------------
  const ws = wb.addWorksheet('Resumen', {
    views: [{ showGridLines: false }],
  });

  ws.getCell('A1').value = 'CONCILIACIÓN DE NOVEDADES DE INVENTARIO – ZONA MZ';
  ws.getCell('A1').font = { name: FONT_NAME, size: 14, bold: true, color: { argb: COLOR_HDR_BG } };
  ws.getCell('A2').value =
    'Valores en azul = datos tomados del archivo original (hojas Base y Tabla). Negro = fórmulas sobre la hoja Plan_Accion.';
  ws.getCell('A2').font = { name: FONT_NAME, size: 9, italic: true };

  const sec = (r: number, title: string) => {
    ws.getCell(r, 1).value = title;
    ws.getCell(r, 1).font = { name: FONT_NAME, size: 10, bold: true };
    for (let c = 1; c <= 8; c++) {
      ws.getCell(r, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_SEC_BG } };
    }
  };

  // Sección 1: Datos de la base
  sec(4, '1. Datos de la base');
  const datosBase: Array<[string, number | { formula: string; result?: number }, string | null]> = [
    ['Líneas totales (ubicación+SKU)', result.totales.lineasTotales, 'Filas de la hoja Base con SKU.'],
    ['Saldo Swiftlog (und)', result.totales.saldoSwiftlog, "Suma de 'Saldos Swiftlog'."],
    [
      'Definitivo físico (und)',
      result.totales.definitivoFisico,
      'Recalculado con la regla del Excel (1er conteo si coincide con el saldo; si no, 2do conteo).',
    ],
    ['Diferencia neta (und)', { formula: 'B7-B6', result: result.totales.diferenciaNeta }, null],
  ];

  datosBase.forEach(([lab, val, note], idx) => {
    const rowNum = 5 + idx;
    ws.getCell(rowNum, 1).value = lab;
    ws.getCell(rowNum, 1).font = { name: FONT_NAME, size: 10 };
    const cell = ws.getCell(rowNum, 2);
    cell.value = val;
    cell.font =
      typeof val === 'number'
        ? { name: FONT_NAME, size: 10, color: { argb: '0000FF' } }
        : { name: FONT_NAME, size: 10 };
    cell.numFmt = '#,##0;-#,##0;0';
    if (note) cell.note = note;
  });

  ws.getCell(9, 1).value = 'Líneas con novedad';
  ws.getCell(9, 1).font = { name: FONT_NAME, size: 10 };
  ws.getCell(9, 2).value = result.totales.lineasConNovedad;
  ws.getCell(9, 2).font = { name: FONT_NAME, size: 10, color: { argb: '0000FF' } };
  ws.getCell(9, 2).numFmt = '#,##0';

  ws.getCell(10, 1).value = '% de líneas con novedad';
  ws.getCell(10, 1).font = { name: FONT_NAME, size: 10 };
  ws.getCell(10, 2).value = {
    formula: 'IF(B5=0,0,B9/B5)',
    result: result.totales.porcentajeNovedad,
  };
  ws.getCell(10, 2).font = { name: FONT_NAME, size: 10 };
  ws.getCell(10, 2).numFmt = '0.00%';

  // Sección 2: Qué hacer: novedades por clasificación
  sec(12, '2. Qué hacer: novedades por clasificación');
  const hdr2 = [
    'Clasificación',
    'Líneas',
    'Unid. (+)',
    'Unid. (−)',
    'Neto',
    'Ajuste Swiftlog (und)',
    'Manual (hoja Tabla)',
    'Dif. vs manual',
  ];
  hdr2.forEach((h, idx) => {
    const c = ws.getCell(13, idx + 1);
    c.value = h;
    c.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_HDR_BG } };
    c.border = thinBorder;
    c.alignment = { horizontal: 'center', wrapText: true };
  });

  const lastPlanRow = result.plan.length + 1;
  const pa = 'Plan_Accion';
  const cc = 'N'; // Clasificación
  const cq = 'O'; // Qty cubierta
  const cj = 'S'; // Ajuste Swiftlog

  result.resumenClases.forEach((rc, idx) => {
    const k = 14 + idx;
    ws.getCell(k, 1).value = rc.clasificacion;
    ws.getCell(k, 2).value = {
      formula: `COUNTIFS(${pa}!$${cc}$2:$${cc}$${lastPlanRow},A${k})`,
      result: rc.lineas,
    };
    ws.getCell(k, 3).value = {
      formula: `SUMIFS(${pa}!$${cq}$2:$${cq}$${lastPlanRow},${pa}!$${cc}$2:$${cc}$${lastPlanRow},A${k},${pa}!$${cq}$2:$${cq}$${lastPlanRow},">0")`,
      result: rc.unidPos,
    };
    ws.getCell(k, 4).value = {
      formula: `SUMIFS(${pa}!$${cq}$2:$${cq}$${lastPlanRow},${pa}!$${cc}$2:$${cc}$${lastPlanRow},A${k},${pa}!$${cq}$2:$${cq}$${lastPlanRow},"<0")`,
      result: rc.unidNeg,
    };
    ws.getCell(k, 5).value = { formula: `C${k}+D${k}`, result: rc.neto };
    ws.getCell(k, 6).value = {
      formula: `SUMIFS(${pa}!$${cj}$2:$${cj}$${lastPlanRow},${pa}!$${cc}$2:$${cc}$${lastPlanRow},A${k})`,
      result: rc.ajusteSwiftlog,
    };

    if (rc.manualTabla === null) {
      ws.getCell(k, 7).value = 'n/d';
      ws.getCell(k, 8).value = 'n/d';
    } else {
      ws.getCell(k, 7).value = rc.manualTabla;
      ws.getCell(k, 7).font = { name: FONT_NAME, size: 10, color: { argb: '0000FF' } };
      ws.getCell(k, 8).value = {
        formula: `ABS(E${k})-G${k}`,
        result: rc.difVsManual ?? 0,
      };
    }

    for (let c = 1; c <= 8; c++) {
      const cell = ws.getCell(k, c);
      cell.border = thinBorder;
      if (!(c === 7 && rc.manualTabla !== null)) {
        cell.font = { name: FONT_NAME, size: 10 };
      }
      if (c > 1) cell.numFmt = '#,##0;-#,##0;0';
    }
  });

  const kt = 14 + ORDEN_CLASES.length;
  ws.getCell(kt, 1).value = 'TOTAL';
  const sumCols = ['B', 'C', 'D', 'E', 'F'];
  const sumResults = [
    result.plan.length,
    result.resumenClases.reduce((s, x) => s + x.unidPos, 0),
    result.resumenClases.reduce((s, x) => s + x.unidNeg, 0),
    result.totales.netoPlanAccion,
    result.totales.ajusteNetoPrograma,
  ];
  sumCols.forEach((L, idx) => {
    ws.getCell(kt, idx + 2).value = {
      formula: `SUM(${L}14:${L}${kt - 1})`,
      result: sumResults[idx],
    };
  });
  for (let c = 1; c <= 8; c++) {
    const cell = ws.getCell(kt, c);
    cell.font = { name: FONT_NAME, size: 10, bold: true };
    cell.border = thinBorder;
    if (c > 1) cell.numFmt = '#,##0;-#,##0;0';
  }
  ws.getCell(kt + 1, 1).value =
    "Dif. vs manual = unidades del programa − unidades de la hoja 'Tabla' (positivo: el programa clasificó más). Ver hoja Comparativo_Manual.";
  ws.getCell(kt + 1, 1).font = { name: FONT_NAME, size: 9, italic: true };

  // Sección 3: Cuadre de control
  const r0 = kt + 3;
  sec(r0, '3. Cuadre de control');
  ws.getCell(r0 + 1, 1).value = 'Neto de Plan_Accion (und)';
  ws.getCell(r0 + 1, 2).value = { formula: `E${kt}`, result: result.totales.netoPlanAccion };
  ws.getCell(r0 + 1, 2).numFmt = '#,##0;-#,##0;0';

  ws.getCell(r0 + 2, 1).value = 'Diferencia neta de la base (und)';
  ws.getCell(r0 + 2, 2).value = { formula: 'B8', result: result.totales.diferenciaNeta };
  ws.getCell(r0 + 2, 2).numFmt = '#,##0;-#,##0;0';

  ws.getCell(r0 + 3, 1).value = '¿Cuadra?';
  ws.getCell(r0 + 3, 1).font = { name: FONT_NAME, size: 10, bold: true };
  ws.getCell(r0 + 3, 2).value = {
    formula: `IF(B${r0 + 1}=B${r0 + 2},"OK – todas las unidades están clasificadas","REVISAR")`,
    result: result.totales.cuadraTotal ? 'OK – todas las unidades están clasificadas' : 'REVISAR',
  };
  ws.getCell(r0 + 3, 2).font = { name: FONT_NAME, size: 10, bold: true };

  const idxCrNeg = 14 + ORDEN_CLASES.indexOf(C_CR_NEG);
  const idxCrPos = 14 + ORDEN_CLASES.indexOf(C_CR_POS);
  const idxCuNeg = 14 + ORDEN_CLASES.indexOf(C_CU_NEG);
  const idxCuPos = 14 + ORDEN_CLASES.indexOf(C_CU_POS);

  ws.getCell(r0 + 4, 1).value = 'Cruces de talla: positivos = negativos';
  ws.getCell(r0 + 4, 2).value = {
    formula: `IF(E${idxCrNeg}+E${idxCrPos}=0,"OK","REVISAR")`,
    result: result.totales.cuadraCruces ? 'OK' : 'REVISAR',
  };

  ws.getCell(r0 + 5, 1).value = 'Traslados: salidas = entradas';
  ws.getCell(r0 + 5, 2).value = {
    formula: `IF(E${idxCuNeg}+E${idxCuPos}=0,"OK","REVISAR")`,
    result: result.totales.cuadraTraslados ? 'OK' : 'REVISAR',
  };

  const iClass = (c: string) => 14 + ORDEN_CLASES.indexOf(c as (typeof ORDEN_CLASES)[number]);
  ws.getCell(r0 + 6, 1).value = "Neto de la hoja 'Tabla' manual (und)";
  ws.getCell(r0 + 6, 2).value = {
    formula: `-G${iClass(C_CU_NEG)}+G${iClass(C_CU_POS)}+G${iClass(C_QI)}-G${iClass(C_CR_NEG)}+G${iClass(C_CR_POS)}+G${iClass(C_CIERRE_Q)}-G${iClass(C_FALT)}+G${iClass(C_SOBR)}`,
    result: result.totales.netoManualTabla ?? 0,
  };
  ws.getCell(r0 + 6, 2).numFmt = '#,##0;-#,##0;0';
  ws.getCell(r0 + 6, 2).note =
    'Faltante y negativos restan; sobrante, positivos, QI y Cierre de Q suman.';

  ws.getCell(r0 + 7, 1).value = 'Tabla manual vs diferencia neta real (und)';
  ws.getCell(r0 + 7, 2).value = {
    formula: `B${r0 + 6}-B8`,
    result: result.totales.difManualVsReal ?? 0,
  };
  ws.getCell(r0 + 7, 2).numFmt = '#,##0;-#,##0;0';
  ws.getCell(r0 + 7, 3).value =
    "La Tabla manual no cuadra con la base: faltan las unidades de 'Novedad Ciclico 19 Dic'.";
  ws.getCell(r0 + 7, 3).font = { name: FONT_NAME, size: 9, italic: true };

  ws.getCell(r0 + 8, 1).value = 'Ajuste neto Swiftlog – programa (und)';
  ws.getCell(r0 + 8, 2).value = { formula: `F${kt}`, result: result.totales.ajusteNetoPrograma };
  ws.getCell(r0 + 8, 2).numFmt = '#,##0;-#,##0;0';

  ws.getCell(r0 + 9, 1).value = 'Ajuste neto – columna Qty Ajustar manual (und)';
  ws.getCell(r0 + 9, 2).value = result.totales.ajusteNetoManual;
  ws.getCell(r0 + 9, 2).font = { name: FONT_NAME, size: 10, color: { argb: '0000FF' } };
  ws.getCell(r0 + 9, 2).numFmt = '#,##0;-#,##0;0';
  ws.getCell(r0 + 9, 2).note = "Suma de la columna 'Qty Ajustar' de la hoja Base.";

  ws.getCell(r0 + 10, 1).value = 'Diferencia de ajuste programa − manual (und)';
  ws.getCell(r0 + 10, 2).value = {
    formula: `B${r0 + 8}-B${r0 + 9}`,
    result: result.totales.difAjusteProgVsManual,
  };
  ws.getCell(r0 + 10, 2).numFmt = '#,##0;-#,##0;0';
  ws.getCell(r0 + 10, 3).value =
    'El manual no ajusta el remanente sobrante de los cruces Pos/Sobrante (+11) ni el Cíclico (+4), y ajusta ±1 un traslado (IG0601600).';
  ws.getCell(r0 + 10, 3).font = { name: FONT_NAME, size: 9, italic: true };

  // Sección 4: Alertas de control
  const r1 = r0 + 12;
  sec(r1, '4. Alertas de control (ver hoja Alertas_Control)');
  ['Código', 'Casos', 'Unidades en juego', 'Qué significa'].forEach((h, idx) => {
    const c = ws.getCell(r1 + 1, idx + 1);
    c.value = h;
    c.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_HDR_BG } };
    c.border = thinBorder;
  });

  const lastAlRow = Math.max(result.alertas.length + 1, 2);
  result.resumenAlertas.forEach((ra, idx) => {
    const k = r1 + 2 + idx;
    ws.getCell(k, 1).value = ra.codigo;
    ws.getCell(k, 2).value = {
      formula: `COUNTIF(Alertas_Control!$A$2:$A$${lastAlRow},A${k})`,
      result: ra.casos,
    };
    if (ra.codigo === 'SIN_2DO_CONTEO') {
      ws.getCell(k, 3).value = {
        formula: `SUMIFS(Alertas_Control!$G$2:$G$${lastAlRow},Alertas_Control!$A$2:$A$${lastAlRow},A${k})`,
        result: ra.unidadesEnJuego ?? 0,
      };
      ws.getCell(k, 3).note = 'Suma del 1er conteo de las líneas afectadas (unidades que el Excel descarta).';
    } else {
      ws.getCell(k, 3).value = '';
    }
    ws.getCell(k, 4).value = ra.descripcion;
    for (let c = 1; c <= 4; c++) {
      ws.getCell(k, c).font = { name: FONT_NAME, size: 10 };
      ws.getCell(k, c).border = thinBorder;
    }
    ws.getCell(k, 3).numFmt = '#,##0';
  });

  ws.getColumn(1).width = 38;
  for (let c = 2; c <= 8; c++) ws.getColumn(c).width = 17;

  // -------------------------------------------------------------------------
  // 2. Plan_Accion
  // -------------------------------------------------------------------------
  const wp = wb.addWorksheet('Plan_Accion', { views: [{ zoomScale: 90 }] });
  const planHeaders = [
    'ID',
    'Fila Base',
    'Item',
    'Ubicación',
    'SKU',
    'Artículo',
    'Talla',
    'DIV',
    'Saldo',
    '1er Conteo',
    '2do Conteo',
    'Definitivo',
    'Dif. línea',
    'Clasificación',
    'Qty cubierta',
    'Contraparte',
    'Acción a ejecutar',
    'Tipo en Swiftlog',
    'Ajuste Swiftlog',
    'Prioridad',
    'Validación previa',
    'Alertas',
    'Estado',
    'Responsable',
    'Observaciones',
    'Reason Code',
  ];
  const planRows = result.plan.map((p) => [
    p.id,
    p.filaBase,
    p.item,
    p.ubicacion,
    p.sku,
    p.articulo,
    p.talla,
    p.div,
    p.saldo,
    p.conteo1,
    p.conteo2,
    p.definitivo,
    p.difLinea,
    p.clasificacion,
    p.qtyCubierta,
    p.contraparte || null,
    p.accion,
    p.tipoSwiftlog,
    p.ajusteSwiftlog,
    p.prioridad,
    p.validacionPrevia || null,
    p.alertas || null,
    p.estado,
    p.responsable || null,
    p.observaciones || null,
    getPlanRowReasonCode(p),
  ]);
  const planWidths: Record<string, number> = {
    ID: 6,
    'Fila Base': 9,
    Item: 8,
    Ubicación: 11,
    SKU: 12,
    Artículo: 9,
    Talla: 7,
    DIV: 9,
    Saldo: 8,
    '1er Conteo': 9,
    '2do Conteo': 9,
    Definitivo: 10,
    'Dif. línea': 9,
    Clasificación: 25,
    'Qty cubierta': 10,
    Contraparte: 38,
    'Acción a ejecutar': 80,
    'Tipo en Swiftlog': 24,
    'Ajuste Swiftlog': 11,
    Prioridad: 10,
    'Validación previa': 45,
    Alertas: 34,
    Estado: 12,
    Responsable: 14,
    Observaciones: 28,
    'Reason Code': 22,
  };
  writeStyledTable(
    wp,
    planHeaders,
    planRows,
    planWidths,
    new Set(['Acción a ejecutar', 'Validación previa', 'Alertas', 'Contraparte'])
  );

  // Colores de prioridad + validación de lista en Estado
  const prioColors: Record<string, string> = {
    Alta: 'F8CBAD',
    Media: 'FFE699',
    Baja: 'C6E0B4',
  };
  result.plan.forEach((p, idx) => {
    const rowNum = 2 + idx;
    const prioCell = wp.getCell(rowNum, 20);
    prioCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: prioColors[p.prioridad] ?? 'FFFFFF' },
    };
    wp.getCell(rowNum, 23).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"Pendiente,En proceso,Ejecutado,Rechazado"'],
    };
  });

  // -------------------------------------------------------------------------
  // 2b. Reason_Codes (Resumen con las 6 razones exactas)
  // -------------------------------------------------------------------------
  const wrCode = wb.addWorksheet('Reason_Codes');
  const rcSummary =
    result.resumenReasonCodes ??
    buildResumenReasonCodes(
      result.plan,
      result.totales.lineasTotales,
      result.totales.lineasConNovedad,
      result.totales.unidadesSinDiferencia ?? 0
    );
  writeStyledTable(
    wrCode,
    ['Reason Code', 'Líneas', 'Unid. (+)', 'Unid. (−)', 'Neto', 'Ajuste Swiftlog', 'Criterio de Análisis'],
    rcSummary.map((r) => [
      r.reasonCode,
      r.lineas,
      r.unidPos,
      r.unidNeg,
      r.neto,
      r.ajusteSwiftlog,
      r.descripcion,
    ]),
    {
      'Reason Code': 24,
      Líneas: 12,
      'Unid. (+)': 12,
      'Unid. (−)': 12,
      Neto: 12,
      'Ajuste Swiftlog': 16,
      'Criterio de Análisis': 70,
    },
    new Set(['Criterio de Análisis'])
  );

  // -------------------------------------------------------------------------
  // 3. Cambios_Ubicacion
  // -------------------------------------------------------------------------
  const wc = wb.addWorksheet('Cambios_Ubicacion');
  writeStyledTable(
    wc,
    [
      'SKU',
      'Artículo',
      'Talla',
      'DIV',
      'Ubicación ORIGEN (sale)',
      'Fila Base origen',
      'Ubicación DESTINO (entra)',
      'Fila Base destino',
      'Unidades a mover',
      'Mismo pasillo',
      'Acción',
    ],
    result.cambiosUbicacion.map((c) => [
      c.sku,
      c.articulo,
      c.talla,
      c.div,
      c.ubicacionOrigen,
      c.filaOrigen,
      c.ubicacionDestino,
      c.filaDestino,
      c.unidadesMover,
      c.mismoPasillo,
      c.accion,
    ]),
    {
      SKU: 12,
      Acción: 80,
      'Unidades a mover': 11,
      'Ubicación ORIGEN (sale)': 16,
      'Ubicación DESTINO (entra)': 16,
    },
    new Set(['Acción'])
  );

  // -------------------------------------------------------------------------
  // 4. Cruces_Talla
  // -------------------------------------------------------------------------
  const wt = wb.addWorksheet('Cruces_Talla');
  writeStyledTable(
    wt,
    [
      'Artículo',
      'DIV',
      'Talla NEGATIVA (faltó)',
      'SKU negativo',
      'Ubicación neg.',
      'Fila Base neg.',
      'Talla POSITIVA (sobró)',
      'SKU positivo',
      'Ubicación pos.',
      'Fila Base pos.',
      'Unidades cruzadas',
      'Acción',
    ],
    result.crucesTalla.map((c) => [
      c.articulo,
      c.div,
      c.tallaNeg,
      c.skuNeg,
      c.ubicacionNeg,
      c.filaNeg,
      c.tallaPos,
      c.skuPos,
      c.ubicacionPos,
      c.filaPos,
      c.unidadesCruzadas,
      c.accion,
    ]),
    {
      Acción: 90,
      'SKU negativo': 12,
      'SKU positivo': 12,
      'Unidades cruzadas': 11,
    },
    new Set(['Acción'])
  );

  // -------------------------------------------------------------------------
  // 5. Alertas_Control
  // -------------------------------------------------------------------------
  const wa = wb.addWorksheet('Alertas_Control');
  writeStyledTable(
    wa,
    [
      'Código',
      'Severidad',
      'Ubicación',
      'SKU',
      'DIV',
      'Saldo',
      '1er Conteo',
      '2do Conteo',
      'Definitivo',
      'Fila Base',
      'Detalle',
      'Acción recomendada',
    ],
    result.alertas.map((a) => [
      a.codigo,
      a.severidad,
      a.ubicacion,
      a.sku,
      a.div,
      a.saldo,
      a.conteo1,
      a.conteo2,
      a.definitivo,
      a.filaBase,
      a.detalle,
      a.accionRecomendada,
    ]),
    {
      Código: 27,
      Severidad: 10,
      Ubicación: 11,
      SKU: 12,
      Detalle: 80,
      'Acción recomendada': 60,
      'Fila Base': 9,
    },
    new Set(['Detalle', 'Acción recomendada'])
  );

  // -------------------------------------------------------------------------
  // 6. Comparativo_Manual
  // -------------------------------------------------------------------------
  const wm = wb.addWorksheet('Comparativo_Manual');
  if (result.comparativo.length === 0) {
    wm.getCell('A1').value = 'Sin diferencias de clasificación contra el trabajo manual.';
  } else {
    writeStyledTable(
      wm,
      [
        'Fila Base',
        'Ubicación',
        'SKU',
        'Talla',
        'Dif. línea',
        'Reason Code MANUAL',
        'Clasificación PROGRAMA',
        'Observación',
      ],
      result.comparativo.map((c) => [
        c.filaBase,
        c.ubicacion,
        c.sku,
        c.talla,
        c.difLinea,
        c.reasonCodeManual,
        c.clasificacionPrograma,
        c.observacion,
      ]),
      {
        'Reason Code MANUAL': 32,
        'Clasificación PROGRAMA': 28,
        Observación: 80,
        SKU: 12,
      },
      new Set(['Observación'])
    );
  }

  // -------------------------------------------------------------------------
  // 7. Reglas
  // -------------------------------------------------------------------------
  const wr = wb.addWorksheet('Reglas', { views: [{ showGridLines: false }] });
  wr.getColumn(1).width = 6;
  wr.getColumn(2).width = 120;
  const u = result.meta.umbral;
  const reglasRows: Array<[string, string]> = [
    ['H', 'HOJA DE RUTA: en qué orden ejecutar'],
    [
      '1',
      'BLOQUEANTES: resolver las alertas SIN_2DO_CONTEO, 3ER_CONTEO_RECOMENDADO y 2DO_CONTEO_IGNORADO (hoja Alertas_Control) ANTES de ajustar. Cambian el definitivo.',
    ],
    ['2', 'Re-ejecutar el programa con los reconteos ya digitados en la Base (el programa recalcula todo).'],
    ['3', 'Cambios de ubicación (hoja Cambios_Ubicacion): ejecutar traslados en Swiftlog. No generan ajuste de inventario.'],
    ['4', 'Justificadas: QI (traslado desde QI), Cierre de Q (validar con soporte del cierre) y Cíclico (ajuste + con soporte).'],
    ['5', 'Cruces de talla (hoja Cruces_Talla): ajuste − y + por artículo, neto 0, con la misma referencia/soporte.'],
    ['6', "Faltantes y Sobrantes: primero buscar/validar (columna 'Validación previa'); luego ajuste con aprobación según prioridad."],
    ['7', "Cuadre final: hoja Resumen debe decir 'OK'. Marcar Estado = Ejecutado en Plan_Accion."],
    ['', ''],
    ['H', 'REGLAS DE CLASIFICACIÓN (orden de prioridad)'],
    ['A', 'Definitivo = 1er conteo si coincide con el saldo Swiftlog; si no, 2do conteo. (Misma regla del Excel.) Diferencia = Definitivo − Saldo.'],
    ['B', "Justificadas: si la columna Justificación contiene 'QI', 'CIERRE' o 'CICLICO' y la diferencia es positiva, la línea se clasifica así y NO participa en cruces."],
    ['C', 'Cambio de ubicación: mismo SKU, una ubicación con diferencia negativa y otra con positiva. Se empareja priorizando el mismo pasillo (prefijo antes del primer punto).'],
    ['D', 'Cruce de talla: mismo ARTÍCULO (6 primeros caracteres del SKU), distinto SKU (talla), negativo con positivo. Se cruza la cantidad mínima; el resto sigue como faltante/sobrante.'],
    ['E', `Faltante/Sobrante: remanente no cruzado. Si la cantidad es >= ${u} und, o hay conflicto entre conteos, prioridad Alta y 3er conteo antes de ajustar.`],
    ['', ''],
    ['H', 'SUPUESTOS Y LIMITACIONES'],
    ['•', `Umbral de validación = ${u} und (parámetro --umbral al ejecutar el programa). No hay costos en la base, por lo que el umbral es en unidades.`],
    ['•', "La hoja Base no trae 'Unidad Justificada' diligenciada: se asume que toda la diferencia positiva de una línea justificada está cubierta por la justificación."],
    ['•', 'Cierre de Q: el programa NO ordena ajuste (igual que el trabajo manual, que dejó Qty Ajustar vacío). Confirmar con el cierre que las unidades ya entran al sistema.'],
    ['•', "Los traslados se emparejan por SKU sin validar si la ubicación origen es vecina de la destino; la columna 'Mismo pasillo' ayuda a priorizar."],
    ['•', 'Las tallas se limpian de espacios; el artículo es LEFT(SKU,6) igual que la columna Articulo de la Base.'],
  ];

  reglasRows.forEach(([a, b], idx) => {
    const rNum = idx + 1;
    const c1 = wr.getCell(rNum, 1);
    const c2 = wr.getCell(rNum, 2);
    c1.value = a === 'H' ? null : a;
    c1.font = { name: FONT_NAME, size: 10, bold: true };
    c2.value = b;
    c2.font = { name: FONT_NAME, size: 10, bold: a === 'H' };
    c2.alignment = { wrapText: true, vertical: 'top' };
    if (a === 'H') {
      c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_SEC_BG } };
      c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_SEC_BG } };
    }
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = result.meta.isSnapshot
    ? 'Plan_de_Accion_MZ_Inventario.xlsx'
    : `Plan_de_Accion_${result.meta.sourceName.replace(/\.xlsx?$/i, '')}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function descargarPythonScript(): Promise<void> {
  const res = await fetch('/assets/aistudio/conciliador_inventario_cf3cb4cb.py');
  const text = await res.text();
  const blob = new Blob([text], { type: 'text/x-python;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'conciliador_inventario.py';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportarConteosExcel(conteos: ConteoProgramadoRecord[]): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Kuehne+Nagel · Conciliador MZ';
  const ws = wb.addWorksheet('Programacion_Conteos');

  writeStyledTable(
    ws,
    [
      'Ubicación',
      'SKU',
      'Artículo',
      'Talla',
      'DIV',
      'Tipo Conteo',
      'Prioridad',
      'Motivo',
      'Saldo Swiftlog',
      '1er Conteo',
      '2do Conteo',
      '3er Conteo (Físico)',
      'Dif. vs Saldo',
      'Responsable',
      'Fecha',
      'Turno',
      'Estado',
      'Notas',
    ],
    conteos.map((c) => [
      c.ubicacion,
      c.sku,
      c.articulo,
      c.talla,
      c.div,
      c.tipoConteo,
      c.prioridad,
      c.motivo,
      c.saldoSwiftlog,
      c.conteo1,
      c.conteo2,
      c.conteo3,
      c.conteo3 !== null ? c.conteo3 - c.saldoSwiftlog : null,
      c.responsable || null,
      c.fechaProgramada,
      c.turno,
      c.estado,
      c.notas || null,
    ]),
    {
      Ubicación: 13,
      SKU: 14,
      Motivo: 26,
      Responsable: 20,
      Notas: 40,
      '3er Conteo (Físico)': 16,
    },
    new Set(['Notas'])
  );

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Programacion_3er_Conteo_${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportarBaseConReasonCodesExcel(
  rows: BaseRow[],
  result: ConciliacionResult
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Kuehne+Nagel · Conciliador MZ';

  const planByIdx = new Map<number, typeof result.plan>();
  for (const p of result.plan) {
    const list = planByIdx.get(p.idx) ?? [];
    list.push(p);
    planByIdx.set(p.idx, list);
  }

  const wsRes = wb.addWorksheet('Resumen_Reason_Codes');
  const rcSummary =
    result.resumenReasonCodes ??
    buildResumenReasonCodes(
      result.plan,
      result.totales.lineasTotales,
      result.totales.lineasConNovedad,
      result.totales.unidadesSinDiferencia ?? 0
    );
  writeStyledTable(
    wsRes,
    ['Reason Code', 'Líneas', 'Unid. (+)', 'Unid. (−)', 'Neto', 'Ajuste Swiftlog', 'Descripción'],
    rcSummary.map((r) => [
      r.reasonCode,
      r.lineas,
      r.unidPos,
      r.unidNeg,
      r.neto,
      r.ajusteSwiftlog,
      r.descripcion,
    ]),
    {
      'Reason Code': 24,
      Descripción: 65,
      'Ajuste Swiftlog': 16,
    },
    new Set(['Descripción'])
  );

  // Si hay filas en memoria (Excel cargado), exportamos fila a fila (o si es snapshot grande, solo novedades + resumen)
  const useRows = rows.length > 0 && rows.length <= 60000 ? rows : [];
  if (useRows.length > 0 && !result.meta.isSnapshot) {
    const wsBase = wb.addWorksheet('Base_Con_Reason_Code');
    writeStyledTable(
      wsBase,
      [
        'Item',
        'Zona',
        'DIV',
        'Talla',
        'Ubicación',
        'Sku',
        'Articulo',
        'Saldos Swiftlog',
        'Primer Conteo',
        'Diferencia',
        'Segundo Conteo',
        'Definitivo',
        'Dif. Neta',
        'Reason Code',
        'Contraparte / Detalle',
        'Acción Recomendada',
      ],
      useRows.map((r) => {
        const matches = planByIdx.get(r.idx) ?? [];
        const reason =
          matches.length === 0
            ? 'Sin Diferencia'
            : Array.from(new Set(matches.map((m) => getPlanRowReasonCode(m)))).join(' / ');
        const contra = matches.map((m) => m.contraparte).filter(Boolean).join(' | ');
        const accion =
          matches.length === 0
            ? 'Sin novedad'
            : matches.map((m) => m.accion).join(' | ');
        return [
          r.item,
          r.zona ?? '',
          r.div,
          r.talla,
          r.ubicacion,
          r.sku,
          r.articulo,
          r.saldo,
          r.p1,
          r.diferenciaEstado || (r.p1 === r.saldo ? 'ok' : 'conteo'),
          r.p2,
          r.defProg,
          r.dif,
          reason,
          contra || null,
          accion,
        ];
      }),
      {
        Sku: 14,
        Ubicación: 13,
        'Reason Code': 24,
        'Contraparte / Detalle': 36,
        'Acción Recomendada': 65,
      },
      new Set(['Contraparte / Detalle', 'Acción Recomendada'])
    );
  } else {
    const wsNov = wb.addWorksheet('Novedades_Reason_Code');
    writeStyledTable(
      wsNov,
      [
        'Fila Base',
        'Item',
        'Zona',
        'DIV',
        'Talla',
        'Ubicación',
        'Sku',
        'Articulo',
        'Saldos Swiftlog',
        'Primer Conteo',
        'Segundo Conteo',
        'Definitivo',
        'Dif. Neta',
        'Reason Code',
        'Contraparte',
        'Acción Recomendada',
      ],
      result.plan.map((p) => [
        p.filaBase,
        p.item,
        p.zona ?? '',
        p.div,
        p.talla,
        p.ubicacion,
        p.sku,
        p.articulo,
        p.saldo,
        p.conteo1,
        p.conteo2,
        p.definitivo,
        p.difLinea,
        getPlanRowReasonCode(p),
        p.contraparte || null,
        p.accion,
      ]),
      {
        Sku: 14,
        Ubicación: 13,
        'Reason Code': 24,
        Contraparte: 36,
        'Acción Recomendada': 65,
      },
      new Set(['Contraparte', 'Acción Recomendada'])
    );
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Analisis_Reason_Codes_${result.meta.sourceName.replace(/\.xlsx?$/i, '')}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

