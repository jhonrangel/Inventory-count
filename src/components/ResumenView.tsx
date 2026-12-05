import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarPlus,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { buildResumenReasonCodes, getPlanRowReasonCode } from '../engine/conciliador';
import {
  Clasificacion,
  CodigoAlerta,
  ConciliacionResult,
  ORDEN_REASON_CODES,
  ReasonCode,
} from '../engine/types';
import { AnimatedNumber } from './AnimatedNumber';
import { Card3D } from './Card3D';

export type ProcessingStage =
  | null
  | 'reading'
  | 'counting'
  | 'matching'
  | 'saving';

interface ResumenViewProps {
  result: ConciliacionResult;
  processingStage: ProcessingStage;
  processingFileName: string | null;
  dbCount: number;
  onQuickFileUpload: (file: File) => Promise<void>;
  onNavigatePlan: (opts?: { clasificacion?: Clasificacion; reasonCode?: ReasonCode }) => void;
  onNavigateAlertas: (codigo?: CodigoAlerta) => void;
  onNavigateComparativo: () => void;
  onNavigateConteos: () => void;
  onOpenUpload: () => void;
  onOpenDb: () => void;
  onLoadDemo: () => void;
  onResetBlank: () => void;
  onExportReasonExcel: () => void;
}

const fmt = (n: number) => Math.round(n).toLocaleString('es-CO');
const fmtSigned = (n: number) => {
  const r = Math.round(n);
  return r > 0 ? `+${r.toLocaleString('es-CO')}` : r.toLocaleString('es-CO');
};

const REASON_COLOR: Record<
  ReasonCode,
  { accent: string; bar: string; shortAction: string; textClass: string }
> = {
  'Cambio Ubicación': {
    accent: '#00529B',
    bar: '#0066B2',
    shortAction: 'Traslado en Swiftlog · No ajustar',
    textClass: 'text-[#00529B]',
  },
  'Cruce de Tallas Neg': {
    accent: '#0284C7',
    bar: '#0EA5E9',
    shortAction: 'Ajuste (−) compensado con talla (+)',
    textClass: 'text-sky-700',
  },
  'Cruce de Tallas Pos': {
    accent: '#0369A1',
    bar: '#38BDF8',
    shortAction: 'Ajuste (+) compensado con talla (−)',
    textClass: 'text-[#00529B]',
  },
  Faltante: {
    accent: '#DC2626',
    bar: '#EF4444',
    shortAction: 'Buscar o aplicar ajuste negativo',
    textClass: 'text-red-600',
  },
  Sobrante: {
    accent: '#D97706',
    bar: '#F59E0B',
    shortAction: 'Validar origen o ajuste positivo',
    textClass: 'text-amber-700',
  },
  'Sin Diferencia': {
    accent: '#16A34A',
    bar: '#22C55E',
    shortAction: 'Conteo cuadrado · Sin acción',
    textClass: 'text-emerald-700',
  },
};

const STAGES: Array<{ id: Exclude<ProcessingStage, null>; label: string }> = [
  { id: 'reading', label: 'Leyendo hojas y columnas del Excel' },
  { id: 'counting', label: 'Validando Saldos Swiftlog, 1er y 2do Conteo' },
  { id: 'matching', label: 'Determinando los 6 Reason Codes y cruces' },
  { id: 'saving', label: 'Actualizando dashboard y BD compartida' },
];

export const ResumenView: React.FC<ResumenViewProps> = ({
  result,
  processingStage,
  processingFileName,
  dbCount,
  onQuickFileUpload,
  onNavigatePlan,
  onNavigateAlertas,
  onNavigateComparativo,
  onNavigateConteos,
  onOpenUpload,
  onOpenDb,
  onLoadDemo,
  onResetBlank,
  onExportReasonExcel,
}) => {
  const { totales, resumenClases, resumenAlertas, meta, plan } = result;
  const isEmpty = totales.lineasTotales === 0;
  const quickInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [hoveredReason, setHoveredReason] = useState<ReasonCode | null>(null);
  const [tableTab, setTableTab] = useState<'reason' | 'clase'>('reason');

  const handleDropOrSelect = async (file: File) => {
    setQuickError(null);
    try {
      await onQuickFileUpload(file);
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : 'No se pudo procesar el archivo Excel.');
    }
  };

  const resumenReasons = useMemo(
    () =>
      result.resumenReasonCodes ??
      buildResumenReasonCodes(
        plan,
        totales.lineasTotales,
        totales.lineasConNovedad,
        totales.unidadesSinDiferencia ?? 0
      ),
    [result.resumenReasonCodes, plan, totales]
  );

  const novReasons = useMemo(
    () => resumenReasons.filter((r) => r.reasonCode !== 'Sin Diferencia'),
    [resumenReasons]
  );

  const exactitudPct = useMemo(() => {
    if (totales.lineasTotales === 0) return 0;
    const sinDif =
      totales.lineasSinDiferencia ?? Math.max(0, totales.lineasTotales - totales.lineasConNovedad);
    return (sinDif / totales.lineasTotales) * 100;
  }, [totales]);

  const unidadesNetoCero = useMemo(() => {
    const cu = result.cambiosUbicacion.reduce((s, c) => s + c.unidadesMover, 0);
    const cr = result.crucesTalla.reduce((s, c) => s + c.unidadesCruzadas, 0);
    return { cu, cr, totalPares: cu + cr };
  }, [result.cambiosUbicacion, result.crucesTalla]);

  // Breakdown por Pasillo y DIV
  const { topPasillos, divStats } = useMemo(() => {
    const pasilloMap = new Map<string, { pasillo: string; lineas: number; absUnid: number; neto: number }>();
    const divMap = new Map<string, { div: string; lineas: number; absUnid: number; neto: number }>();
    for (const p of plan) {
      const pasillo = p.ubicacion.split('.')[0] || 'SIN';
      const curP = pasilloMap.get(pasillo) ?? { pasillo, lineas: 0, absUnid: 0, neto: 0 };
      curP.lineas += 1;
      curP.absUnid += Math.abs(p.qtyCubierta);
      curP.neto += p.qtyCubierta;
      pasilloMap.set(pasillo, curP);

      const d = p.div || 'SIN DIV';
      const curD = divMap.get(d) ?? { div: d, lineas: 0, absUnid: 0, neto: 0 };
      curD.lineas += 1;
      curD.absUnid += Math.abs(p.qtyCubierta);
      curD.neto += p.qtyCubierta;
      divMap.set(d, curD);
    }
    return {
      topPasillos: Array.from(pasilloMap.values())
        .sort((a, b) => b.absUnid - a.absUnid || b.lineas - a.lineas)
        .slice(0, 6),
      divStats: Array.from(divMap.values())
        .sort((a, b) => b.lineas - a.lineas)
        .slice(0, 5),
    };
  }, [plan]);

  const donutSegments = useMemo(() => {
    const totalNovLineas = novReasons.reduce((s, r) => s + r.lineas, 0);
    const r = 52;
    const circ = 2 * Math.PI * r;
    if (totalNovLineas === 0) return [];
    let offset = 0;
    return novReasons.map((item) => {
      const pct = item.lineas / totalNovLineas;
      const dash = pct * circ;
      const seg = {
        ...item,
        pct,
        dash,
        offset,
        circ,
        color: REASON_COLOR[item.reasonCode].bar,
      };
      offset += dash;
      return seg;
    });
  }, [novReasons]);

  const maxReasonAbs = useMemo(
    () =>
      Math.max(
        1,
        ...novReasons.map((r) => Math.max(r.unidPos, Math.abs(r.unidNeg)))
      ),
    [novReasons]
  );

  const maxPasilloUnid = useMemo(
    () => Math.max(1, ...topPasillos.map((p) => p.absUnid)),
    [topPasillos]
  );

  const maxAbsClase = Math.max(
    1,
    ...resumenClases.map((c) => Math.max(Math.abs(c.unidPos), Math.abs(c.unidNeg)))
  );

  const sin2doAlert = resumenAlertas.find((a) => a.codigo === 'SIN_2DO_CONTEO');
  const tercerAlert = resumenAlertas.find((a) => a.codigo === '3ER_CONTEO_RECOMENDADO');
  const ignoradoAlert = resumenAlertas.find((a) => a.codigo === '2DO_CONTEO_IGNORADO');
  const bloqueantes =
    (sin2doAlert?.casos ?? 0) + (tercerAlert?.casos ?? 0) + (ignoradoAlert?.casos ?? 0);

  const activeDonutInfo = useMemo(() => {
    if (hoveredReason && hoveredReason !== 'Sin Diferencia') {
      return novReasons.find((r) => r.reasonCode === hoveredReason) ?? null;
    }
    return null;
  }, [hoveredReason, novReasons]);

  const reasonQuickCheck = useMemo(() => {
    const counts = new Map<ReasonCode, number>();
    for (const rc of ORDEN_REASON_CODES) counts.set(rc, 0);
    for (const p of plan) {
      const rc = getPlanRowReasonCode(p);
      counts.set(rc, (counts.get(rc) ?? 0) + 1);
    }
    return counts;
  }, [plan]);

  const currentStageIdx = processingStage
    ? STAGES.findIndex((s) => s.id === processingStage)
    : -1;

  return (
    <div className="space-y-7">
      {/* Progreso en vivo cuando procesa Excel */}
      {processingStage && (
        <Card3D variant="navy" className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <div className="flex items-center gap-3">
              <Loader2 className="w-5 h-5 text-sky-300 animate-spin shrink-0" />
              <div>
                <h2 className="text-base font-semibold text-white">
                  Procesando {processingFileName || 'archivo Excel'}...
                </h2>
                <p className="text-xs text-sky-200">
                  Calculando diferencias, Reason Codes y cruces de inventario
                </p>
              </div>
            </div>
            <span className="font-mono tabular-nums text-xs text-sky-200">
              Paso {currentStageIdx + 1} de {STAGES.length}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {STAGES.map((st, idx) => {
              const done = idx < currentStageIdx;
              const active = idx === currentStageIdx;
              return (
                <div
                  key={st.id}
                  className={`px-3.5 py-2.5 rounded-lg border text-xs transition-colors ${
                    done
                      ? 'bg-[#00468B]/60 border-sky-400/50 text-white'
                      : active
                      ? 'bg-[#00529B] border-sky-300 text-white font-semibold'
                      : 'bg-[#001D3D]/50 border-[#003E7E] text-sky-200/60'
                  }`}
                >
                  0{idx + 1}. {st.label}
                </div>
              );
            })}
          </div>
        </Card3D>
      )}

      {/* Zona principal: En blanco esperando Excel O Barra rápida con datos cargados */}
      {isEmpty && !processingStage ? (
        <Card3D className="p-6 sm:p-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-5 space-y-3">
              <h2 className="text-xl font-bold text-[#002B5C] tracking-tight">
                Sube tu Excel para iniciar el análisis
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Los indicadores están en cero listos para recibir tu archivo. Al cargarlo, el sistema lee tus columnas, calcula el definitivo, determina los 6 Reason Codes y llena todos los tableros al instante.
              </p>
              <div className="pt-2 flex flex-wrap items-center gap-3">
                {dbCount > 0 && (
                  <button
                    type="button"
                    onClick={onOpenDb}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#003366] bg-[#EFF6FC] hover:bg-[#DFEEFB] border border-[#BFDBFE] rounded-md transition-colors whitespace-nowrap"
                  >
                    <Database className="w-3.5 h-3.5" />
                    Abrir análisis en BD ({fmt(dbCount)})
                  </button>
                )}
                <button
                  type="button"
                  onClick={onLoadDemo}
                  className="text-xs font-medium text-[#00529B] hover:text-[#002B5C] underline whitespace-nowrap"
                >
                  Cargar ejemplo Zona MZ
                </button>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleDropOrSelect(f);
                }}
                onClick={() => quickInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
                  dragging
                    ? 'border-[#00529B] bg-[#E6F1FC] scale-[1.01]'
                    : 'border-[#93C5FD] hover:border-[#00529B] bg-[#F4F9FF]'
                }`}
              >
                <input
                  ref={quickInputRef}
                  type="file"
                  accept=".xlsx,.xlsm,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleDropOrSelect(f);
                    e.target.value = '';
                  }}
                />
                <div className="mx-auto w-14 h-14 rounded-2xl bg-[#002B5C] text-white flex items-center justify-center mb-3 shadow-md">
                  <Upload className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-[#002B5C]">
                  Arrastra tu archivo Excel (.xlsx) aquí o haz clic para seleccionarlo
                </p>
                <p className="text-xs text-slate-500 mt-1.5">
                  Item · Zona · DIV · Talla · Ubicación · Sku · Articulo · Saldos Swiftlog · Primer Conteo · Diferencia · Segundo Conteo
                </p>
              </div>
              {quickError && (
                <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
                  {quickError}
                </div>
              )}
            </div>
          </div>
        </Card3D>
      ) : !processingStage ? (
        <Card3D className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <h2 className="text-lg font-semibold text-[#002B5C] tracking-tight">
                Análisis automático por Reason Code · {meta.sourceName}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {fmt(totales.lineasTotales)} líneas procesadas desde la hoja {meta.sheetName} (fila {meta.headerRow}). Todo cuadrado en las 6 razones operativas.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onResetBlank}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-[#002B5C] bg-white border border-[#CBDCEB] hover:bg-[#F5FAFF] rounded-md transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Limpiar pantalla
              </button>
              <button
                type="button"
                onClick={onOpenUpload}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#003366] bg-[#EFF6FC] hover:bg-[#DFEEFB] border border-[#BFDBFE] rounded-md transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Cargar otro Excel
              </button>
              <button
                type="button"
                onClick={onExportReasonExcel}
                className="kn-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#003366] hover:bg-[#00468B] rounded-md whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Descargar Excel con Reason Codes
              </button>
              <button
                type="button"
                onClick={onNavigateConteos}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#00529B] bg-white hover:bg-[#F5FAFF] border border-[#CBDCEB] rounded-md transition-colors whitespace-nowrap"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                3er Conteo
              </button>
            </div>
          </div>
        </Card3D>
      ) : null}

      {/* 4 KPI Cards con Efecto 3D y Conteo Animado */}
      <section aria-label="Indicadores principales en 3D">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <Card3D variant="navy" className="p-5 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-sky-200">Exactitud del inventario</p>
              <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-white">
                {isEmpty ? (
                  '0,0%'
                ) : (
                  <AnimatedNumber
                    value={exactitudPct}
                    formatter={(n) => `${n.toFixed(1).replace('.', ',')}%`}
                  />
                )}
              </p>
            </div>
            <div className="mt-4 space-y-2">
              <div className="h-2 w-full bg-[#001D3D] rounded-full overflow-hidden">
                <div
                  className="h-full bg-sky-400 rounded-full transition-all duration-500"
                  style={{ width: isEmpty ? '0%' : `${Math.min(100, Math.max(4, exactitudPct))}%` }}
                />
              </div>
              <p className="text-xs text-sky-100/90 font-mono tabular-nums">
                <AnimatedNumber value={Math.max(0, totales.lineasTotales - totales.lineasConNovedad)} /> OK de{' '}
                <AnimatedNumber value={totales.lineasTotales} /> líneas
              </p>
            </div>
          </Card3D>

          <Card3D className="p-5 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Saldo Swiftlog vs Físico</p>
              <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#002B5C]">
                <AnimatedNumber value={totales.definitivoFisico} />{' '}
                <span className="text-xs font-normal text-slate-500">und fís.</span>
              </p>
            </div>
            <div className="mt-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-600">
                <span>Sistema Swiftlog</span>
                <span className="font-semibold text-[#002B5C]">
                  <AnimatedNumber value={totales.saldoSwiftlog} /> und
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                {isEmpty ? 'Esperando carga de archivo' : `Hoja ${meta.sheetName} · Fila ${meta.headerRow}`}
              </p>
            </div>
          </Card3D>

          <Card3D
            onClick={isEmpty ? undefined : () => onNavigatePlan()}
            ariaLabel={isEmpty ? undefined : 'Ver todas las novedades del plan de acción'}
            className="p-5 flex flex-col justify-between"
          >
            <div>
              <p className="text-xs font-medium text-slate-500">Diferencia neta a conciliar</p>
              <p
                className={`mt-2 text-3xl font-bold font-mono tabular-nums ${
                  totales.diferenciaNeta < 0
                    ? 'text-red-600'
                    : totales.diferenciaNeta > 0
                    ? 'text-emerald-600'
                    : 'text-[#002B5C]'
                }`}
              >
                <AnimatedNumber value={totales.diferenciaNeta} formatter={fmtSigned} />{' '}
                <span className="text-sm font-normal text-slate-500">und</span>
              </p>
            </div>
            <div className="mt-4 flex items-center justify-between text-xs">
              <span className="font-mono tabular-nums text-[#00529B] font-medium">
                <AnimatedNumber value={totales.lineasConNovedad} /> novedades (
                <AnimatedNumber value={plan.length} /> acciones)
              </span>
              {!isEmpty && <ArrowRight className="w-3.5 h-3.5 text-[#00529B]" />}
            </div>
          </Card3D>

          <Card3D
            onClick={isEmpty ? undefined : () => onNavigateAlertas()}
            ariaLabel={isEmpty ? undefined : 'Revisar alertas de conteo'}
            className="p-5 flex flex-col justify-between"
          >
            <div>
              <p className="text-xs font-medium text-slate-500">Cruces Neto 0 y Alertas</p>
              <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#002B5C]">
                <AnimatedNumber value={unidadesNetoCero.totalPares} />{' '}
                <span className="text-xs font-normal text-slate-500">und cruzadas</span>
              </p>
            </div>
            <div className="mt-4 flex items-center justify-between text-xs">
              <span
                className={
                  isEmpty
                    ? 'text-slate-400 font-mono tabular-nums'
                    : bloqueantes > 0
                    ? 'text-amber-700 font-semibold font-mono tabular-nums'
                    : 'text-emerald-700 font-semibold'
                }
              >
                {isEmpty
                  ? '0 alertas pendientes'
                  : bloqueantes > 0
                  ? `${fmt(bloqueantes)} alertas de reconteo`
                  : 'Sin alertas bloqueantes'}
              </span>
              {!isEmpty && <ArrowRight className="w-3.5 h-3.5 text-[#00529B]" />}
            </div>
          </Card3D>
        </div>
      </section>

      {/* 6 Tarjetas 3D de Reason Code */}
      <section aria-label="Razones determinadas del inventario" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#002B5C]">
              Reason Codes determinados ({fmt(totales.lineasTotales)} líneas)
            </h2>
            <p className="text-xs text-slate-500">
              {isEmpty
                ? 'Las 6 razones se llenarán automáticamente apenas subas tu archivo Excel'
                : 'Haz clic en cualquiera de las razones con novedad para ver el detalle fila por fila'}
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#00529B]">
            Umbral 3er conteo: ≥ {meta.umbral} und
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {resumenReasons.map((rc) => {
            const theme = REASON_COLOR[rc.reasonCode];
            const isSinDif = rc.reasonCode === 'Sin Diferencia';
            const sharePct = isEmpty
              ? 0
              : totales.lineasConNovedad > 0 && !isSinDif
              ? Math.round((rc.lineas / Math.max(1, plan.length)) * 100)
              : Math.round((rc.lineas / Math.max(1, totales.lineasTotales)) * 100);

            return (
              <Card3D
                key={rc.reasonCode}
                onClick={
                  isEmpty || isSinDif
                    ? undefined
                    : () => onNavigatePlan({ reasonCode: rc.reasonCode })
                }
                ariaLabel={isEmpty || isSinDif ? undefined : `Filtrar plan por ${rc.reasonCode}`}
                className="p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className={`text-sm font-bold ${theme.textClass}`}>{rc.reasonCode}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">{theme.shortAction}</p>
                  </div>
                  <span className="font-mono tabular-nums text-xs font-semibold text-[#002B5C]">
                    {sharePct}%
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 pt-3 border-t border-slate-100">
                  <div>
                    <p className="text-[11px] text-slate-500">Líneas</p>
                    <p className="text-xl font-bold font-mono tabular-nums text-[#002B5C]">
                      <AnimatedNumber value={rc.lineas} />
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-slate-500">
                      {isSinDif ? 'Unidades cuadradas' : 'Unidades (Neto)'}
                    </p>
                    <p
                      className={`text-xl font-bold font-mono tabular-nums ${
                        isEmpty
                          ? 'text-slate-400'
                          : isSinDif
                          ? 'text-emerald-700'
                          : rc.neto < 0
                          ? 'text-red-600'
                          : rc.neto > 0
                          ? 'text-emerald-700'
                          : 'text-[#002B5C]'
                      }`}
                    >
                      {isSinDif ? (
                        <AnimatedNumber value={rc.unidades} />
                      ) : rc.reasonCode === 'Cambio Ubicación' ? (
                        <>
                          <AnimatedNumber value={rc.unidPos} /> mov.
                        </>
                      ) : (
                        <AnimatedNumber value={rc.neto} formatter={fmtSigned} />
                      )}
                    </p>
                  </div>
                </div>

                <div className="mt-3 h-1.5 w-full bg-[#EFF6FC] rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: isEmpty ? '0%' : `${Math.max(4, Math.min(100, sharePct))}%`,
                      backgroundColor: theme.bar,
                    }}
                  />
                </div>
              </Card3D>
            );
          })}
        </div>
      </section>

      {/* Dashboards y Tablas Detalladas (se muestran en vivo cuando hay datos cargados) */}
      {!isEmpty && (
        <>
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Gráfico 1: Impacto de Unidades por Reason Code */}
            <Card3D maxTilt={2.5} className="lg:col-span-7 p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
                  <div>
                    <h2 className="text-base font-semibold text-[#002B5C]">
                      Dashboard de Impacto por Reason Code (Unidades + / −)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Balance de entradas (+) y salidas (−) detectadas en el archivo
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-semibold text-[#00529B]">
                    Neto {fmtSigned(totales.diferenciaNeta)} und
                  </span>
                </div>

                <div className="mt-5 space-y-4">
                  {novReasons.map((rc) => {
                    const posW = Math.round((rc.unidPos / maxReasonAbs) * 100);
                    const negW = Math.round((Math.abs(rc.unidNeg) / maxReasonAbs) * 100);
                    const isHover = hoveredReason === rc.reasonCode;
                    return (
                      <div
                        key={rc.reasonCode}
                        onMouseEnter={() => setHoveredReason(rc.reasonCode)}
                        onMouseLeave={() => setHoveredReason(null)}
                        onClick={() => onNavigatePlan({ reasonCode: rc.reasonCode })}
                        className={`p-2.5 -mx-2.5 rounded-lg cursor-pointer transition-colors ${
                          isHover ? 'bg-[#EFF6FC]' : 'hover:bg-[#F8FBFF]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="font-semibold text-[#002B5C]">
                            {rc.reasonCode}{' '}
                            <span className="font-normal text-slate-500 font-mono tabular-nums">
                              ({fmt(reasonQuickCheck.get(rc.reasonCode) ?? rc.lineas)} acc.)
                            </span>
                          </span>
                          <div className="flex items-center gap-3 font-mono tabular-nums">
                            {rc.unidPos > 0 && (
                              <span className="text-emerald-700 font-medium">+{fmt(rc.unidPos)}</span>
                            )}
                            {rc.unidNeg < 0 && (
                              <span className="text-red-600 font-medium">{fmt(rc.unidNeg)}</span>
                            )}
                            <span className="text-[#002B5C] font-semibold">
                              Neto {fmtSigned(rc.neto)}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5 h-3.5 items-center">
                          <div className="flex justify-end bg-[#F1F5F9] h-full rounded-l overflow-hidden">
                            {rc.unidNeg < 0 && (
                              <div
                                className="h-full bg-red-500 rounded-l transition-all duration-500"
                                style={{ width: `${Math.max(5, negW)}%` }}
                              />
                            )}
                          </div>
                          <div className="flex justify-start bg-[#EFF6FC] h-full rounded-r overflow-hidden">
                            {rc.unidPos > 0 && (
                              <div
                                className="h-full rounded-r transition-all duration-500"
                                style={{
                                  width: `${Math.max(5, posW)}%`,
                                  backgroundColor: REASON_COLOR[rc.reasonCode].bar,
                                }}
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>← Salidas / Faltantes (−) · Entradas / Sobrantes (+) →</span>
                <button
                  type="button"
                  onClick={() => onNavigatePlan()}
                  className="text-[#00529B] hover:text-[#002B5C] font-medium inline-flex items-center gap-1 whitespace-nowrap"
                >
                  Explorar tabla
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </Card3D>

            {/* Gráfico 2: Donut de Distribución de Novedades */}
            <Card3D maxTilt={2.5} className="lg:col-span-5 p-6 flex flex-col justify-between">
              <div>
                <div className="pb-4 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-[#002B5C]">
                      Composición de Novedades
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Participación por Reason Code sobre las acciones
                    </p>
                  </div>
                  {totales.cuadraTotal ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" />
                      Cuadre OK
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600">
                      <AlertTriangle className="w-4 h-4" />
                      Revisar
                    </span>
                  )}
                </div>

                <div className="mt-5 flex flex-col sm:flex-row items-center gap-5">
                  <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
                    <svg viewBox="0 0 132 132" className="w-full h-full -rotate-90">
                      <circle
                        cx="66"
                        cy="66"
                        r="52"
                        fill="none"
                        stroke="#EFF6FC"
                        strokeWidth="16"
                      />
                      {donutSegments.map((seg) => (
                        <circle
                          key={seg.reasonCode}
                          cx="66"
                          cy="66"
                          r="52"
                          fill="none"
                          stroke={seg.color}
                          strokeWidth={hoveredReason === seg.reasonCode ? 20 : 16}
                          strokeDasharray={`${seg.dash} ${seg.circ}`}
                          strokeDashoffset={-seg.offset}
                          className="cursor-pointer transition-all duration-150"
                          onMouseEnter={() => setHoveredReason(seg.reasonCode)}
                          onMouseLeave={() => setHoveredReason(null)}
                          onClick={() => onNavigatePlan({ reasonCode: seg.reasonCode })}
                        />
                      ))}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
                      <span className="text-lg font-bold font-mono tabular-nums text-[#002B5C]">
                        {activeDonutInfo ? fmt(activeDonutInfo.lineas) : fmt(plan.length)}
                      </span>
                      <span className="text-[10px] text-slate-500 leading-tight max-w-[78px] truncate">
                        {activeDonutInfo ? activeDonutInfo.reasonCode : 'acciones'}
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 w-full space-y-2">
                    {donutSegments.map((seg) => (
                      <button
                        key={seg.reasonCode}
                        type="button"
                        onMouseEnter={() => setHoveredReason(seg.reasonCode)}
                        onMouseLeave={() => setHoveredReason(null)}
                        onClick={() => onNavigatePlan({ reasonCode: seg.reasonCode })}
                        className="w-full flex items-center justify-between gap-2 text-xs py-1 px-2 rounded hover:bg-[#EFF6FC] transition-colors text-left"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: seg.color }}
                          />
                          <span className="truncate text-[#002B5C] font-medium">{seg.reasonCode}</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-600 shrink-0">
                          {fmt(seg.lineas)} ({Math.round(seg.pct * 100)}%)
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-600">
                  Traslados: <strong className="text-emerald-700">{totales.cuadraTraslados ? 'OK' : 'Revisar'}</strong> · Cruces:{' '}
                  <strong className="text-emerald-700">{totales.cuadraCruces ? 'OK' : 'Revisar'}</strong>
                </span>
                <button
                  type="button"
                  onClick={onNavigateComparativo}
                  className="text-[#00529B] hover:text-[#002B5C] font-medium inline-flex items-center gap-1 whitespace-nowrap"
                >
                  Ver comparativo
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </Card3D>
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <Card3D maxTilt={2} className="lg:col-span-5 p-6">
              <div className="pb-4 border-b border-slate-100">
                <h2 className="text-base font-semibold text-[#002B5C]">
                  Pasillos y DIV con mayor novedad
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Concentración física por pasillo (prefijo de ubicación)
                </p>
              </div>

              <div className="mt-4 space-y-3">
                {topPasillos.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">Sin novedades registradas por pasillo.</p>
                ) : (
                  topPasillos.map((p) => {
                    const w = Math.round((p.absUnid / maxPasilloUnid) * 100);
                    return (
                      <div key={p.pasillo} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono font-semibold text-[#002B5C]">
                            Pasillo {p.pasillo}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600">
                            {fmt(p.lineas)} lín · {fmt(p.absUnid)} und ({fmtSigned(p.neto)})
                          </span>
                        </div>
                        <div className="h-2 bg-[#EFF6FC] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#00529B] rounded-full"
                            style={{ width: `${Math.max(6, w)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {divStats.length > 0 && (
                <div className="mt-5 pt-4 border-t border-slate-100">
                  <p className="text-xs font-semibold text-[#002B5C] mb-2">Resumen por DIV</p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {divStats.map((d) => (
                      <div
                        key={d.div}
                        className="px-3 py-2 bg-[#F8FBFF] border border-[#D6E4F0] rounded-md"
                      >
                        <p className="text-xs font-mono font-semibold text-[#002B5C]">{d.div}</p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-600">
                          {fmt(d.lineas)} lín · {fmtSigned(d.neto)} und
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card3D>

            <Card3D maxTilt={2} className="lg:col-span-7 p-6">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-base font-semibold text-[#002B5C]">
                    Puntos clave para revisar antes de cerrar
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Conteos pendientes, diferencias grandes y validaciones de control
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateAlertas()}
                  className="text-xs font-medium text-[#00529B] hover:text-[#002B5C] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  Ver alertas ({fmt(result.alertas.length)})
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="divide-y divide-slate-100 mt-1">
                {resumenAlertas
                  .filter((ra) => ra.casos > 0)
                  .map((ra) => (
                    <div key={ra.codigo} className="py-3 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#002B5C]">
                          {ra.codigo.replace(/_/g, ' ')}{' '}
                          <span className="font-mono tabular-nums text-[#00529B]">
                            · {fmt(ra.casos)} casos
                            {ra.unidadesEnJuego !== null ? ` (${fmt(ra.unidadesEnJuego)} und)` : ''}
                          </span>
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">{ra.descripcion}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigateAlertas(ra.codigo)}
                        className="px-3 py-1.5 text-xs font-medium text-[#003366] bg-[#EFF6FC] hover:bg-[#003366] hover:text-white rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        Revisar
                      </button>
                    </div>
                  ))}
                {result.alertas.length === 0 && (
                  <div className="py-8 text-center text-sm text-emerald-700 font-medium">
                    No se detectaron conflictos de 1er/2do conteo ni duplicados en este archivo.
                  </div>
                )}
              </div>
            </Card3D>
          </section>

          {/* Tabla Resumen Detallada */}
          <section className="kn-card-3d rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#D6E4F0] flex flex-wrap items-center justify-between gap-4 bg-white">
              <div>
                <h2 className="text-base font-semibold text-[#002B5C]">
                  Resumen consolidado de cuadre
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Cambia entre la vista simplificada por Reason Code o el desglose técnico completo
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#EFF6FC] rounded-md">
                <button
                  type="button"
                  onClick={() => setTableTab('reason')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    tableTab === 'reason'
                      ? 'bg-white text-[#002B5C] shadow-xs'
                      : 'text-slate-600 hover:text-[#002B5C]'
                  }`}
                >
                  Por Reason Code (6)
                </button>
                <button
                  type="button"
                  onClick={() => setTableTab('clase')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    tableTab === 'clase'
                      ? 'bg-white text-[#002B5C] shadow-xs'
                      : 'text-slate-600 hover:text-[#002B5C]'
                  }`}
                >
                  Detalle técnico (9)
                </button>
              </div>
            </div>

            <div className="overflow-x-auto bg-white">
              {tableTab === 'reason' ? (
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#EFF6FC] border-b border-[#D6E4F0] text-xs font-semibold text-[#003366]">
                      <th className="py-3 px-4 text-left">Reason Code</th>
                      <th className="py-3 px-4 text-right">Líneas</th>
                      <th className="py-3 px-4 text-right">Unid. (+)</th>
                      <th className="py-3 px-4 text-right">Unid. (−)</th>
                      <th className="py-3 px-4 text-right">Neto</th>
                      <th className="py-3 px-4 text-right">Ajuste Swiftlog</th>
                      <th className="py-3 px-4 text-left">Análisis operativo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {resumenReasons.map((rc) => {
                      const isSinDif = rc.reasonCode === 'Sin Diferencia';
                      return (
                        <tr
                          key={rc.reasonCode}
                          onClick={() => {
                            if (!isSinDif) onNavigatePlan({ reasonCode: rc.reasonCode });
                          }}
                          className={`${
                            isSinDif ? '' : 'hover:bg-[#F5FAFF] cursor-pointer'
                          } transition-colors`}
                        >
                          <td className={`py-3 px-4 font-semibold ${REASON_COLOR[rc.reasonCode].textClass}`}>
                            {rc.reasonCode}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                            {fmt(rc.lineas)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                            {rc.unidPos > 0 ? `+${fmt(rc.unidPos)}` : '0'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-red-600">
                            {rc.unidNeg < 0 ? fmt(rc.unidNeg) : '0'}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                              rc.neto < 0
                                ? 'text-red-600'
                                : rc.neto > 0
                                ? 'text-emerald-700'
                                : 'text-slate-700'
                            }`}
                          >
                            {fmtSigned(rc.neto)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#002B5C]">
                            {fmtSigned(rc.ajusteSwiftlog)}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">{rc.descripcion}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#EFF6FC] border-t border-[#D6E4F0] font-semibold text-[#002B5C]">
                      <td className="py-3 px-4">TOTAL BASE</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {fmt(totales.lineasTotales)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                        +{fmt(resumenReasons.reduce((s, c) => s + c.unidPos, 0))}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-red-600">
                        {fmt(resumenReasons.reduce((s, c) => s + c.unidNeg, 0))}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {fmtSigned(totales.netoPlanAccion)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {fmtSigned(totales.ajusteNetoPrograma)}
                      </td>
                      <td className="py-3 px-4 text-xs font-normal text-slate-600">
                        {fmt(plan.length)} acciones generadas · Cuadre {totales.cuadraTotal ? 'OK' : 'Revisar'}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              ) : (
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#EFF6FC] border-b border-[#D6E4F0] text-xs font-semibold text-[#003366]">
                      <th className="py-3 px-4 text-left">Clasificación</th>
                      <th className="py-3 px-4 text-right">Líneas</th>
                      <th className="py-3 px-4 text-right">Unid. (+)</th>
                      <th className="py-3 px-4 text-right">Unid. (−)</th>
                      <th className="py-3 px-4 text-right">Neto</th>
                      <th className="py-3 px-4 text-left w-36">Magnitud</th>
                      <th className="py-3 px-4 text-right">Ajuste Swiftlog</th>
                      <th className="py-3 px-4 text-right">Manual (Tabla)</th>
                      <th className="py-3 px-4 text-right">Dif. vs manual</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {resumenClases.map((rc) => {
                      const posPct = Math.round((rc.unidPos / maxAbsClase) * 100);
                      const negPct = Math.round((Math.abs(rc.unidNeg) / maxAbsClase) * 100);
                      return (
                        <tr
                          key={rc.clasificacion}
                          onClick={() => onNavigatePlan({ clasificacion: rc.clasificacion })}
                          className="hover:bg-[#F5FAFF] cursor-pointer transition-colors"
                        >
                          <td className="py-3 px-4 font-medium text-[#002B5C]">{rc.clasificacion}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                            {fmt(rc.lineas)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                            {rc.unidPos > 0 ? `+${fmt(rc.unidPos)}` : '0'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-red-600">
                            {rc.unidNeg < 0 ? fmt(rc.unidNeg) : '0'}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                              rc.neto < 0
                                ? 'text-red-600'
                                : rc.neto > 0
                                ? 'text-emerald-700'
                                : 'text-slate-700'
                            }`}
                          >
                            {fmtSigned(rc.neto)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1 h-2 bg-[#EFF6FC] rounded overflow-hidden">
                              {rc.unidPos > 0 && (
                                <div
                                  className="h-full bg-[#0066B2]"
                                  style={{ width: `${Math.max(4, posPct)}%` }}
                                />
                              )}
                              {rc.unidNeg < 0 && (
                                <div
                                  className="h-full bg-red-500"
                                  style={{ width: `${Math.max(4, negPct)}%` }}
                                />
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#002B5C] font-medium">
                            {fmtSigned(rc.ajusteSwiftlog)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#00529B]">
                            {rc.manualTabla === null ? 'n/d' : fmt(rc.manualTabla)}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono tabular-nums ${
                              rc.difVsManual && rc.difVsManual !== 0
                                ? 'text-amber-700 font-semibold'
                                : 'text-slate-500'
                            }`}
                          >
                            {rc.difVsManual === null ? 'n/d' : fmtSigned(rc.difVsManual)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#EFF6FC] border-t border-[#D6E4F0] font-semibold text-[#002B5C]">
                      <td className="py-3 px-4">TOTAL</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{fmt(plan.length)}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                        +{fmt(resumenClases.reduce((s, c) => s + c.unidPos, 0))}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-red-600">
                        {fmt(resumenClases.reduce((s, c) => s + c.unidNeg, 0))}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {fmtSigned(totales.netoPlanAccion)}
                      </td>
                      <td className="py-3 px-4" />
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {fmtSigned(totales.ajusteNetoPrograma)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-400">—</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-400">—</td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
};
