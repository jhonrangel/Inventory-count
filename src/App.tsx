import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  CalendarCheck2,
  ClipboardList,
  Database,
  Download,
  FileSpreadsheet,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Upload,
  X,
} from 'lucide-react';
import { auth, loginWithGoogle, logoutUser, testConnection } from './firebase';
import { buildMzSnapshot } from './data/mzSnapshot';
import { ejecutarConciliacion, parsearExcelYConciliar } from './engine/conciliador';
import { exportarBaseConReasonCodesExcel, exportarPlanExcel } from './engine/excelExport';
import {
  ActionEditRecord,
  BaseRow,
  Clasificacion,
  CodigoAlerta,
  ConciliacionMetaRecord,
  ConciliacionResult,
  ConteoProgramadoRecord,
  PlanAccionRow,
  ReasonCode,
} from './engine/types';
import {
  createConteoInDb,
  createConteosBatchInDb,
  deleteConteoInDb,
  loadConciliacionDetail,
  saveActionEditToDb,
  saveConciliacionToDb,
  subscribeActionEdits,
  subscribeConciliaciones,
  subscribeConteos,
  updateConteoInDb,
} from './services/conciliacionStore';
import { ProcessingStage, ResumenView } from './components/ResumenView';
import { PlanAccionView } from './components/PlanAccionView';
import { TrasladosYCruceView } from './components/ParejasView';
import { AlertasView } from './components/AlertasView';
import { ComparativoView } from './components/ComparativoView';
import { ReglasView } from './components/ReglasView';
import { ConteosView, PrefillConteo } from './components/ConteosView';
import { UploadModal } from './components/UploadModal';
import { HistorialDbModal } from './components/HistorialDbModal';

type SectionId = 'resumen' | 'plan' | 'parejas' | 'alertas' | 'conteos' | 'reglas';

const fmt = (n: number) => n.toLocaleString('es-CO');
const waitMs = (ms: number) => new Promise((res) => setTimeout(res, ms));

export default function App() {
  // Auth & Firebase state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dbRecords, setDbRecords] = useState<ConciliacionMetaRecord[]>([]);
  const [activeDbId, setActiveDbId] = useState<string | null>(null);
  const [activeDbResult, setActiveDbResult] = useState<ConciliacionResult | null>(null);
  const [dbActionEdits, setDbActionEdits] = useState<Record<number, ActionEditRecord>>({});
  const [conteos, setConteos] = useState<ConteoProgramadoRecord[]>([]);
  const [loadingDbDetail, setLoadingDbDetail] = useState(false);
  const [savingToDb, setSavingToDb] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Estado inicial EN BLANCO: esperando a que el usuario cargue su Excel
  const [rows, setRows] = useState<BaseRow[]>([]);
  const [tablaManual, setTablaManual] = useState<Record<string, number>>({});
  const [sourceName, setSourceName] = useState<string>('Sin archivo cargado');
  const [isSnapshot, setIsSnapshot] = useState<boolean>(false);
  const [sheetName, setSheetName] = useState<string>('Base');
  const [headerRow, setHeaderRow] = useState<number>(1);
  const [umbral, setUmbral] = useState<number>(5);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [localRowEdits, setLocalRowEdits] = useState<
    Record<number, Partial<Pick<PlanAccionRow, 'estado' | 'responsable' | 'observaciones'>>>
  >({});

  // Progreso visual de procesamiento
  const [processingStage, setProcessingStage] = useState<ProcessingStage>(null);
  const [processingFileName, setProcessingFileName] = useState<string | null>(null);

  // UI state
  const [activeSection, setActiveSection] = useState<SectionId>('resumen');
  const [reglasTab, setReglasTab] = useState<'reglas' | 'comparativo'>('reglas');
  const [planFilterClass, setPlanFilterClass] = useState<Clasificacion | 'Todas'>('Todas');
  const [planFilterReason, setPlanFilterReason] = useState<ReasonCode | 'Todos'>('Todos');
  const [alertaFilterCode, setAlertaFilterCode] = useState<CodigoAlerta | 'Todas'>('Todas');
  const [prefillConteo, setPrefillConteo] = useState<PrefillConteo | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [dbModalOpen, setDbModalOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportingReasons, setExportingReasons] = useState(false);
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Suscribirse a colecciones compartidas cuando hay sesión (sin autocargar datos encima de la pantalla en blanco)
  useEffect(() => {
    if (!authReady || !user) {
      setDbRecords([]);
      setConteos([]);
      return;
    }

    const unsubConc = subscribeConciliaciones((records) => {
      setDbRecords(records);
    });

    const unsubConteos = subscribeConteos((list) => {
      setConteos(list);
    });

    return () => {
      unsubConc();
      unsubConteos();
    };
  }, [authReady, user]);

  // Suscribirse a ediciones colaborativas del archivo activo en BD
  useEffect(() => {
    if (!user || !activeDbId) {
      setDbActionEdits({});
      return;
    }
    const unsub = subscribeActionEdits(activeDbId, (edits) => {
      setDbActionEdits(edits);
    });
    return () => unsub();
  }, [user, activeDbId]);

  const localResult = useMemo(() => {
    return ejecutarConciliacion(rows, {
      umbral,
      tablaManual,
      sourceName,
      isSnapshot,
      sheetName,
      headerRow,
      avisos,
    });
  }, [rows, umbral, tablaManual, sourceName, isSnapshot, sheetName, headerRow, avisos]);

  const result = useMemo(() => {
    const base = activeDbResult ?? localResult;
    const edits = activeDbId ? dbActionEdits : localRowEdits;
    if (Object.keys(edits).length === 0) return base;
    return {
      ...base,
      plan: base.plan.map((p) => {
        const patch = edits[p.id];
        return patch
          ? {
              ...p,
              estado: patch.estado ?? p.estado,
              responsable: patch.responsable ?? p.responsable,
              observaciones: patch.observaciones ?? p.observaciones,
            }
          : p;
      }),
    };
  }, [activeDbResult, localResult, activeDbId, dbActionEdits, localRowEdits]);

  const hasData = result.totales.lineasTotales > 0;

  const handleLogin = useCallback(async () => {
    try {
      await loginWithGoogle();
    } catch {
      setStatusBanner('No se pudo completar el inicio de sesión con Google.');
    }
  }, []);

  const handleUpdatePlanRow = useCallback(
    (
      id: number,
      patch: Partial<Pick<PlanAccionRow, 'estado' | 'responsable' | 'observaciones'>>
    ) => {
      if (activeDbId && user) {
        const current = result.plan.find((p) => p.id === id);
        if (!current) return;
        saveActionEditToDb(
          activeDbId,
          {
            actionId: id,
            estado: patch.estado ?? current.estado,
            responsable: patch.responsable ?? current.responsable,
            observaciones: patch.observaciones ?? current.observaciones,
          },
          user
        );
      } else {
        setLocalRowEdits((prev) => ({
          ...prev,
          [id]: { ...(prev[id] ?? {}), ...patch },
        }));
      }
    },
    [activeDbId, user, result.plan]
  );

  const handleProcessFile = useCallback(
    async (
      file: File,
      opts: { hoja: string; filaEncabezado: number; umbral: number; autoDetect?: boolean }
    ) => {
      setProcessingFileName(file.name);
      setProcessingStage('reading');
      setActiveSection('resumen');
      try {
        const buffer = await file.arrayBuffer();
        await waitMs(180);

        setProcessingStage('counting');
        await waitMs(160);

        setProcessingStage('matching');
        const parsed = parsearExcelYConciliar(buffer, file.name, opts);
        await waitMs(180);

        setRows(parsed.rows);
        setTablaManual(parsed.tablaManual);
        setSourceName(file.name);
        setIsSnapshot(false);
        setSheetName(parsed.result.meta.sheetName);
        setHeaderRow(parsed.result.meta.headerRow);
        setUmbral(opts.umbral);
        setAvisos(parsed.result.avisos);
        setLocalRowEdits({});
        setActiveDbId(null);
        setActiveDbResult(null);

        if (user) {
          setProcessingStage('saving');
          setSavingToDb(true);
          try {
            const newId = await saveConciliacionToDb(parsed.result, user);
            setActiveDbId(newId);
            setActiveDbResult(parsed.result);
            setStatusBanner(
              `Archivo "${file.name}" procesado (${fmt(parsed.rows.length)} líneas) y guardado en la BD compartida.`
            );
          } finally {
            setSavingToDb(false);
          }
        } else {
          setStatusBanner(
            `Archivo "${file.name}" procesado (${fmt(parsed.rows.length)} líneas). Inicia sesión con Google para guardarlo en la BD compartida.`
          );
        }
      } finally {
        setProcessingStage(null);
        setProcessingFileName(null);
      }
    },
    [user]
  );

  const handleQuickFileUpload = useCallback(
    async (file: File) => {
      await handleProcessFile(file, {
        hoja: sheetName,
        filaEncabezado: headerRow,
        umbral,
        autoDetect: true,
      });
    },
    [handleProcessFile, sheetName, headerRow, umbral]
  );

  const handleSaveCurrentToDb = useCallback(async () => {
    if (!hasData) return;
    if (!user) {
      await handleLogin();
      return;
    }
    setSavingToDb(true);
    try {
      const newId = await saveConciliacionToDb(result, user);
      setActiveDbId(newId);
      setActiveDbResult(result);
      setStatusBanner(
        `Análisis "${result.meta.sourceName}" guardado en la base de datos para todo el equipo.`
      );
    } finally {
      setSavingToDb(false);
    }
  }, [hasData, user, result, handleLogin]);

  const handleSelectDbRecord = useCallback(async (rec: ConciliacionMetaRecord) => {
    setLoadingDbDetail(true);
    try {
      const detail = await loadConciliacionDetail(rec);
      setActiveDbId(rec.id);
      setActiveDbResult(detail);
      setSourceName(detail.meta.sourceName);
      setIsSnapshot(detail.meta.isSnapshot);
      setSheetName(detail.meta.sheetName);
      setHeaderRow(detail.meta.headerRow);
      setUmbral(detail.meta.umbral);
      setAvisos(detail.avisos);
      setActiveSection('resumen');
    } finally {
      setLoadingDbDetail(false);
    }
  }, []);

  const handleLoadMzDemo = useCallback(() => {
    const snap = buildMzSnapshot();
    setActiveDbId(null);
    setActiveDbResult(null);
    setRows(snap.rows);
    setTablaManual(snap.tablaManual);
    setSourceName('Snapshot Auditado Zona MZ');
    setIsSnapshot(true);
    setSheetName('Base');
    setHeaderRow(2);
    setUmbral(5);
    setAvisos([]);
    setLocalRowEdits({});
    setActiveSection('resumen');
  }, []);

  const handleResetBlank = useCallback(() => {
    setActiveDbId(null);
    setActiveDbResult(null);
    setRows([]);
    setTablaManual({});
    setSourceName('Sin archivo cargado');
    setIsSnapshot(false);
    setSheetName('Base');
    setHeaderRow(1);
    setAvisos([]);
    setLocalRowEdits({});
    setStatusBanner(null);
    setActiveSection('resumen');
  }, []);

  const handleChangeUmbral = useCallback(
    (next: number) => {
      setUmbral(next);
      if (activeDbResult && !isSnapshot) {
        setStatusBanner('El nuevo umbral aplica al recalcular desde archivo cargado.');
      }
      if (activeDbId && isSnapshot) {
        setActiveDbId(null);
        setActiveDbResult(null);
      }
    },
    [activeDbResult, activeDbId, isSnapshot]
  );

  const handleScheduleFromAnywhere = useCallback((prefill: PrefillConteo) => {
    setPrefillConteo(prefill);
    setActiveSection('conteos');
  }, []);

  const handleExport = async () => {
    if (!hasData) return;
    setExporting(true);
    try {
      await exportarPlanExcel(result);
    } finally {
      setExporting(false);
    }
  };

  const handleExportReasonExcel = async () => {
    if (!hasData) return;
    setExportingReasons(true);
    try {
      await exportarBaseConReasonCodesExcel(rows, result);
    } finally {
      setExportingReasons(false);
    }
  };

  const navItems: Array<{
    id: SectionId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'resumen', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'plan', label: 'Razones y Plan', icon: ClipboardList, count: result.plan.length },
    {
      id: 'parejas',
      label: 'Traslados y Cruces',
      icon: ArrowLeftRight,
      count: result.cambiosUbicacion.length + result.crucesTalla.length,
    },
    { id: 'alertas', label: 'Alertas Conteo', icon: AlertTriangle, count: result.alertas.length },
    {
      id: 'conteos',
      label: '3er Conteo',
      icon: CalendarCheck2,
      count: conteos.length,
    },
    { id: 'reglas', label: 'Reglas y Auditoría', icon: BookOpen },
  ];

  const activeTitle = navItems.find((n) => n.id === activeSection)?.label ?? 'Dashboard';

  return (
    <div className="min-h-screen flex bg-[#F4F8FC] text-[#0B2239]">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#001D3D]/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Kuehne+Nagel Corporate Blue Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-68 bg-[#002B5C] text-white border-r border-[#003E7E] flex flex-col transition-transform duration-150 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-20 px-4 border-b border-[#003E7E] flex items-center justify-between gap-2 bg-[#002652]">
          {!logoError ? (
            <img
              src="/assets/aistudio/image_b87da1bf.png"
              alt="Kuehne+Nagel"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="h-12 w-auto object-contain"
            />
          ) : (
            <span className="font-display font-bold text-base tracking-tight text-white whitespace-nowrap">
              KUEHNE+NAGEL
            </span>
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="p-1 text-sky-200 hover:text-white lg:hidden"
            aria-label="Cerrar menú"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Secciones de conciliación">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'plan') {
                    setPlanFilterClass('Todas');
                    setPlanFilterReason('Todos');
                  }
                  if (item.id === 'alertas') setAlertaFilterCode('Todas');
                  setActiveSection(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#00529B] text-white font-medium shadow-xs'
                    : 'text-sky-100/80 hover:bg-[#003875] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    className={`font-mono tabular-nums text-xs ${
                      active ? 'text-sky-100' : 'text-sky-300/70'
                    }`}
                  >
                    {fmt(item.count)}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Estado BD + Usuario */}
        <div className="p-4 border-t border-[#003E7E] bg-[#002249] space-y-3">
          <div className="text-xs space-y-0.5">
            <p className="font-medium text-white truncate" title={sourceName}>
              {sourceName}
            </p>
            <p className="font-mono tabular-nums text-sky-200/80">
              {hasData
                ? `${fmt(result.totales.lineasTotales)} líneas · ${activeDbId ? 'En BD compartida' : 'Local'}`
                : 'Esperando archivo Excel'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setDbModalOpen(true)}
            className="w-full py-1.5 px-3 text-xs font-medium text-white bg-[#003E7E] hover:bg-[#00529B] rounded-md transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" />
            Historial BD ({fmt(dbRecords.length)})
          </button>

          {user ? (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#003E7E] text-xs">
              <span className="text-sky-100 truncate">
                {user.displayName || user.email}
              </span>
              <button
                type="button"
                onClick={logoutUser}
                className="p-1 text-sky-200 hover:text-white shrink-0"
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleLogin}
              className="w-full py-1.5 px-3 text-xs font-medium text-[#002B5C] bg-white hover:bg-sky-50 rounded-md transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              Iniciar sesión Google
            </button>
          )}
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-[#D6E4F0] px-4 sm:px-8 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="p-2 -ml-2 text-[#003366] hover:text-[#00529B] lg:hidden"
              aria-label="Abrir navegación"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                Kuehne+Nagel · Swiftlog MZ
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-[#002B5C] truncate">{activeTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#003366] bg-[#EFF6FC] border border-[#BFDBFE] hover:bg-[#DFEEFB] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Subir Excel
            </button>
            <button
              type="button"
              disabled={!hasData || exportingReasons}
              onClick={handleExportReasonExcel}
              className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#003366] bg-white border border-[#CBDCEB] hover:bg-[#F5FAFF] disabled:opacity-45 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {exportingReasons ? 'Generando...' : 'Excel Reason Codes'}
            </button>
            <button
              type="button"
              disabled={!hasData || exporting}
              onClick={handleExport}
              className="kn-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#003366] hover:bg-[#00468B] disabled:opacity-45 rounded-md whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {exporting ? 'Generando .xlsx...' : 'Exportar Plan .xlsx'}
            </button>
          </div>
        </header>

        {/* Status / DB sync notification banner */}
        {(statusBanner || avisos.length > 0 || (hasData && !activeDbId && user)) && (
          <div className="mx-4 sm:mx-8 mt-4 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[#EFF6FC] border border-[#BFDBFE] rounded-md text-xs text-[#003366]">
            <span>
              {statusBanner ||
                (avisos.length > 0
                  ? avisos.join(' ')
                  : 'Estás viendo datos locales. Puedes guardarlos en la BD compartida para que todo el equipo los consulte al detalle.')}
            </span>
            <div className="flex items-center gap-3 shrink-0">
              {hasData && !activeDbId && user && (
                <button
                  type="button"
                  disabled={savingToDb}
                  onClick={handleSaveCurrentToDb}
                  className="font-semibold text-[#00529B] hover:text-[#002B5C] underline whitespace-nowrap"
                >
                  {savingToDb ? 'Guardando...' : 'Guardar en BD ahora'}
                </button>
              )}
              {statusBanner && (
                <button
                  type="button"
                  onClick={() => setStatusBanner(null)}
                  className="text-slate-500 hover:text-slate-800"
                  aria-label="Cerrar aviso"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Viewport */}
        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">
          <motion.div
            key={`${activeSection}-${activeDbId ?? 'local'}`}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {activeSection === 'resumen' && (
              <ResumenView
                result={result}
                processingStage={processingStage}
                processingFileName={processingFileName}
                dbCount={dbRecords.length}
                onQuickFileUpload={handleQuickFileUpload}
                onNavigatePlan={(opts) => {
                  setPlanFilterClass(opts?.clasificacion ?? 'Todas');
                  setPlanFilterReason(opts?.reasonCode ?? 'Todos');
                  setActiveSection('plan');
                }}
                onNavigateAlertas={(cod) => {
                  setAlertaFilterCode(cod ?? 'Todas');
                  setActiveSection('alertas');
                }}
                onNavigateComparativo={() => {
                  setReglasTab('comparativo');
                  setActiveSection('reglas');
                }}
                onNavigateConteos={() => setActiveSection('conteos')}
                onOpenUpload={() => setUploadOpen(true)}
                onOpenDb={() => setDbModalOpen(true)}
                onLoadDemo={handleLoadMzDemo}
                onResetBlank={handleResetBlank}
                onExportReasonExcel={handleExportReasonExcel}
              />
            )}

            {activeSection === 'plan' && (
              <PlanAccionView
                key={`${planFilterClass}-${planFilterReason}`}
                plan={result.plan}
                initialClasificacion={planFilterClass}
                initialReasonCode={planFilterReason}
                onUpdateRow={handleUpdatePlanRow}
                onScheduleConteo={handleScheduleFromAnywhere}
              />
            )}

            {activeSection === 'parejas' && (
              <TrasladosYCruceView
                cambiosUbicacion={result.cambiosUbicacion}
                crucesTalla={result.crucesTalla}
              />
            )}

            {activeSection === 'alertas' && (
              <AlertasView
                key={alertaFilterCode}
                alertas={result.alertas}
                resumenAlertas={result.resumenAlertas}
                initialCodigo={alertaFilterCode}
                umbral={umbral}
                onScheduleConteo={handleScheduleFromAnywhere}
              />
            )}

            {activeSection === 'conteos' && (
              <ConteosView
                conteos={conteos}
                activeResult={result}
                activeConciliacionId={activeDbId ?? 'snapshot_mz'}
                isAuthenticated={Boolean(user)}
                prefill={prefillConteo}
                onClearPrefill={() => setPrefillConteo(null)}
                onLoginRequired={handleLogin}
                onCreateConteo={async (payload) => {
                  if (!user) {
                    await handleLogin();
                    return;
                  }
                  await createConteoInDb(payload, user);
                }}
                onCreateBatch={async (items) => {
                  if (!user) {
                    await handleLogin();
                    return;
                  }
                  await createConteosBatchInDb(items, user);
                }}
                onUpdateConteo={async (id, patch) => {
                  await updateConteoInDb(id, patch);
                }}
                onDeleteConteo={async (id) => {
                  await deleteConteoInDb(id);
                }}
              />
            )}

            {activeSection === 'reglas' && (
              <div className="space-y-6">
                <div className="inline-flex items-center gap-1 p-1 bg-white border border-[#D6E4F0] rounded-lg shadow-xs">
                  <button
                    type="button"
                    onClick={() => setReglasTab('reglas')}
                    className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      reglasTab === 'reglas'
                        ? 'bg-[#003366] text-white'
                        : 'text-[#003366] hover:bg-[#EFF6FC]'
                    }`}
                  >
                    Reglas y Ruta Operativa
                  </button>
                  <button
                    type="button"
                    onClick={() => setReglasTab('comparativo')}
                    className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      reglasTab === 'comparativo'
                        ? 'bg-[#003366] text-white'
                        : 'text-[#003366] hover:bg-[#EFF6FC]'
                    }`}
                  >
                    Comparativo Manual ({fmt(result.comparativo.length)})
                  </button>
                </div>

                {reglasTab === 'reglas' ? (
                  <ReglasView umbral={umbral} onChangeUmbral={handleChangeUmbral} />
                ) : (
                  <ComparativoView result={result} />
                )}
              </div>
            )}
          </motion.div>
        </main>
      </div>

      <UploadModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        defaultHoja={sheetName}
        defaultFilaEncabezado={headerRow}
        defaultUmbral={umbral}
        isSnapshotActive={isSnapshot}
        isAuthenticated={Boolean(user)}
        onProcessFile={handleProcessFile}
        onResetSnapshot={handleLoadMzDemo}
      />

      <HistorialDbModal
        isOpen={dbModalOpen}
        onClose={() => setDbModalOpen(false)}
        records={dbRecords}
        activeDbId={activeDbId}
        isAuthenticated={Boolean(user)}
        isLoadingDetail={loadingDbDetail}
        isSavingCurrent={savingToDb}
        onLogin={handleLogin}
        onSelectRecord={handleSelectDbRecord}
        onSaveCurrentToDb={handleSaveCurrentToDb}
      />
    </div>
  );
}
