import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  CalendarPlus,
  Download,
  ListChecks,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ConciliacionResult,
  ConteoProgramadoRecord,
  EstadoConteo,
  PrioridadConteo,
  TipoConteo,
  TurnoConteo,
} from '../engine/types';
import { exportarConteosExcel } from '../engine/excelExport';

export interface PrefillConteo {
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
  notas?: string;
}

interface ConteosViewProps {
  conteos: ConteoProgramadoRecord[];
  activeResult: ConciliacionResult;
  activeConciliacionId: string;
  isAuthenticated: boolean;
  prefill: PrefillConteo | null;
  onClearPrefill: () => void;
  onLoginRequired: () => void;
  onCreateConteo: (
    payload: Omit<
      ConteoProgramadoRecord,
      'id' | 'visibility' | 'createdByUid' | 'createdByName' | 'createdAtIso' | 'updatedAtIso'
    >
  ) => Promise<void>;
  onCreateBatch: (
    items: Array<
      Omit<
        ConteoProgramadoRecord,
        'id' | 'visibility' | 'createdByUid' | 'createdByName' | 'createdAtIso' | 'updatedAtIso'
      >
    >
  ) => Promise<void>;
  onUpdateConteo: (
    id: string,
    patch: Partial<
      Pick<
        ConteoProgramadoRecord,
        'estado' | 'conteo3' | 'responsable' | 'fechaProgramada' | 'turno' | 'notas' | 'prioridad' | 'tipoConteo'
      >
    >
  ) => Promise<void>;
  onDeleteConteo: (id: string) => Promise<void>;
}

const fmt = (n: number) => n.toLocaleString('es-CO');
const fmtSigned = (n: number) => (n > 0 ? `+${fmt(n)}` : fmt(n));

export const ConteosView: React.FC<ConteosViewProps> = ({
  conteos,
  activeResult,
  activeConciliacionId,
  isAuthenticated,
  prefill,
  onClearPrefill,
  onLoginRequired,
  onCreateConteo,
  onCreateBatch,
  onUpdateConteo,
  onDeleteConteo,
}) => {
  const today = new Date().toISOString().slice(0, 10);

  const [formOpen, setFormOpen] = useState(Boolean(prefill));
  const [ubicacion, setUbicacion] = useState(prefill?.ubicacion ?? '');
  const [sku, setSku] = useState(prefill?.sku ?? '');
  const [talla, setTalla] = useState(prefill?.talla ?? '');
  const [div, setDiv] = useState(prefill?.div ?? 'FTW');
  const [tipoConteo, setTipoConteo] = useState<TipoConteo>(prefill?.tipoConteo ?? '3er Conteo');
  const [prioridad, setPrioridad] = useState<PrioridadConteo>(prefill?.prioridad ?? 'Alta');
  const [motivo, setMotivo] = useState(prefill?.motivo ?? '3ER_CONTEO_RECOMENDADO');
  const [saldoSwiftlog, setSaldoSwiftlog] = useState<number>(prefill?.saldoSwiftlog ?? 0);
  const [conteo1, setConteo1] = useState<number>(prefill?.conteo1 ?? 0);
  const [conteo2, setConteo2] = useState<string>(
    prefill?.conteo2 !== null && prefill?.conteo2 !== undefined ? String(prefill.conteo2) : ''
  );
  const [responsable, setResponsable] = useState('');
  const [fechaProgramada, setFechaProgramada] = useState(today);
  const [turno, setTurno] = useState<TurnoConteo>('Mañana');
  const [notas, setNotas] = useState(prefill?.notas ?? '');
  const [submitting, setSubmitting] = useState(false);

  const [search, setSearch] = useState('');
  const [estadoFilter, setEstadoFilter] = useState<EstadoConteo | 'Todos'>('Todos');
  const [batchLoading, setBatchLoading] = useState(false);

  useEffect(() => {
    if (prefill) {
      setFormOpen(true);
      setUbicacion(prefill.ubicacion);
      setSku(prefill.sku);
      setTalla(prefill.talla);
      setDiv(prefill.div);
      setTipoConteo(prefill.tipoConteo);
      setPrioridad(prefill.prioridad);
      setMotivo(prefill.motivo);
      setSaldoSwiftlog(prefill.saldoSwiftlog);
      setConteo1(prefill.conteo1);
      setConteo2(
        prefill.conteo2 !== null && prefill.conteo2 !== undefined ? String(prefill.conteo2) : ''
      );
      setNotas(prefill.notas ?? '');
    }
  }, [prefill]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conteos.filter((c) => {
      if (estadoFilter !== 'Todos' && c.estado !== estadoFilter) return false;
      if (!q) return true;
      return (
        c.sku.toLowerCase().includes(q) ||
        c.ubicacion.toLowerCase().includes(q) ||
        c.responsable.toLowerCase().includes(q) ||
        c.motivo.toLowerCase().includes(q) ||
        c.notas.toLowerCase().includes(q)
      );
    });
  }, [conteos, search, estadoFilter]);

  const stats = useMemo(() => {
    const pendientes = conteos.filter(
      (c) => c.estado === 'Programado' || c.estado === 'En proceso'
    ).length;
    const completados = conteos.filter(
      (c) => c.estado === 'Contado' || c.estado === 'Cerrado'
    ).length;
    const criticos = conteos.filter((c) => c.prioridad === 'Crítica' || c.prioridad === 'Alta').length;
    return { total: conteos.length, pendientes, completados, criticos };
  }, [conteos]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ubicacion.trim() || !sku.trim()) return;
    setSubmitting(true);
    try {
      await onCreateConteo({
        conciliacionId: activeConciliacionId,
        ubicacion: ubicacion.trim().toUpperCase(),
        sku: sku.trim().toUpperCase(),
        articulo: sku.trim().toUpperCase().slice(0, 6),
        talla: talla.trim(),
        div: div.trim(),
        tipoConteo,
        motivo: motivo.trim() || 'Manual',
        prioridad,
        saldoSwiftlog: Number(saldoSwiftlog) || 0,
        conteo1: Number(conteo1) || 0,
        conteo2: conteo2.trim() === '' ? null : Number(conteo2),
        conteo3: null,
        responsable: responsable.trim(),
        fechaProgramada,
        turno,
        estado: 'Programado',
        notas: notas.trim(),
      });
      setUbicacion('');
      setSku('');
      setTalla('');
      setNotas('');
      onClearPrefill();
      setFormOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleScheduleAlertGroup = async (
    codigo: 'SIN_2DO_CONTEO' | '3ER_CONTEO_RECOMENDADO' | 'DIFERENCIA_GRANDE',
    limitCount = 50
  ) => {
    if (!isAuthenticated) {
      onLoginRequired();
      return;
    }
    const existingKeys = new Set(conteos.map((c) => `${c.ubicacion}|${c.sku}|${c.motivo}`));
    const targets = activeResult.alertas
      .filter((a) => a.codigo === codigo && !existingKeys.has(`${a.ubicacion}|${a.sku}|${a.codigo}`))
      .slice(0, limitCount);

    if (targets.length === 0) return;

    setBatchLoading(true);
    try {
      await onCreateBatch(
        targets.map((a) => ({
          conciliacionId: activeConciliacionId,
          ubicacion: a.ubicacion,
          sku: a.sku,
          articulo: a.sku.slice(0, 6),
          talla: '',
          div: a.div,
          tipoConteo: codigo === 'SIN_2DO_CONTEO' ? '2do Conteo' : '3er Conteo',
          motivo: a.codigo,
          prioridad: a.severidad,
          saldoSwiftlog: a.saldo,
          conteo1: a.conteo1,
          conteo2: a.conteo2,
          conteo3: null,
          responsable: '',
          fechaProgramada: today,
          turno: 'Mañana',
          estado: 'Programado',
          notas: a.accionRecomendada.slice(0, 240),
        }))
      );
    } finally {
      setBatchLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="kn-card-3d rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Conteos programados</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#002B5C]">
            {fmt(stats.total)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Sincronizados con el equipo</p>
        </div>
        <div className="kn-card-3d rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Pendientes / En proceso</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-amber-700">
            {fmt(stats.pendientes)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Por ejecutar en piso</p>
        </div>
        <div className="kn-card-3d rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Contados / Cerrados</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
            {fmt(stats.completados)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Con 3er conteo registrado</p>
        </div>
        <div className="kn-card-3d rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Prioridad Crítica / Alta</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#00529B]">
            {fmt(stats.criticos)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Bloqueantes antes de ajuste</p>
        </div>
      </div>

      {/* Programación rápida desde alertas + acciones */}
      <div className="kn-card-3d rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#002B5C]">
              Programación de 2do y 3er Conteo
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Genera órdenes de reconteo desde las alertas detectadas o agenda ubicaciones manualmente.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFormOpen((o) => !o)}
              className="kn-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#003366] hover:bg-[#00468B] rounded-md whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {formOpen ? 'Ocultar formulario' : 'Nuevo conteo manual'}
            </button>
            <button
              type="button"
              disabled={conteos.length === 0}
              onClick={() => exportarConteosExcel(conteos)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#003366] bg-[#EFF6FC] hover:bg-[#DFEEFB] border border-[#BFDBFE] rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar hoja de conteos
            </button>
          </div>
        </div>

        {/* Lotes automáticos desde el análisis */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-600 mr-1 inline-flex items-center gap-1.5">
            <ListChecks className="w-3.5 h-3.5 text-[#00529B]" />
            Programar lote desde alertas:
          </span>
          <button
            type="button"
            disabled={batchLoading}
            onClick={() => handleScheduleAlertGroup('3ER_CONTEO_RECOMENDADO', 50)}
            className="px-3 py-1.5 text-xs font-medium text-[#003366] bg-white border border-[#BFDBFE] hover:bg-[#EFF6FC] rounded-md transition-colors whitespace-nowrap"
          >
            + 3er Conteo Recomendado (
            {fmt(activeResult.alertas.filter((a) => a.codigo === '3ER_CONTEO_RECOMENDADO').length)})
          </button>
          <button
            type="button"
            disabled={batchLoading}
            onClick={() => handleScheduleAlertGroup('DIFERENCIA_GRANDE', 50)}
            className="px-3 py-1.5 text-xs font-medium text-[#003366] bg-white border border-[#BFDBFE] hover:bg-[#EFF6FC] rounded-md transition-colors whitespace-nowrap"
          >
            + Diferencias ≥ {activeResult.meta.umbral} und (
            {fmt(activeResult.alertas.filter((a) => a.codigo === 'DIFERENCIA_GRANDE').length)})
          </button>
          <button
            type="button"
            disabled={batchLoading}
            onClick={() => handleScheduleAlertGroup('SIN_2DO_CONTEO', 25)}
            className="px-3 py-1.5 text-xs font-medium text-[#003366] bg-white border border-[#BFDBFE] hover:bg-[#EFF6FC] rounded-md transition-colors whitespace-nowrap"
          >
            + Top 25 Sin 2do Conteo (incl. 1X.10.D)
          </button>
        </div>

        {/* Formulario animado */}
        <AnimatePresence>
          {formOpen && (
            <motion.form
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onSubmit={handleSubmit}
              className="pt-4 mt-2 border-t border-[#D6E4F0] space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#002B5C] flex items-center gap-2">
                  <CalendarPlus className="w-4 h-4 text-[#00529B]" />
                  Agendar nueva tarea de conteo
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    onClearPrefill();
                    setFormOpen(false);
                  }}
                  className="p-1 text-slate-400 hover:text-slate-700"
                  aria-label="Cerrar formulario"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Ubicación *
                  </label>
                  <input
                    required
                    type="text"
                    value={ubicacion}
                    onChange={(e) => setUbicacion(e.target.value)}
                    placeholder="Ej. 1X.10.D"
                    className="kn-field w-full px-3 py-2 text-xs font-mono bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">SKU *</label>
                  <input
                    required
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="Ej. IG3756640"
                    className="kn-field w-full px-3 py-2 text-xs font-mono bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tipo de conteo
                  </label>
                  <select
                    value={tipoConteo}
                    onChange={(e) => setTipoConteo(e.target.value as TipoConteo)}
                    className="kn-field w-full px-3 py-2 text-xs bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                  >
                    <option value="3er Conteo">3er Conteo</option>
                    <option value="2do Conteo">2do Conteo</option>
                    <option value="Auditoría Cíclica">Auditoría Cíclica</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Prioridad
                  </label>
                  <select
                    value={prioridad}
                    onChange={(e) => setPrioridad(e.target.value as PrioridadConteo)}
                    className="kn-field w-full px-3 py-2 text-xs bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                  >
                    <option value="Crítica">Crítica</option>
                    <option value="Alta">Alta</option>
                    <option value="Media">Media</option>
                    <option value="Baja">Baja</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Responsable asignado
                  </label>
                  <input
                    type="text"
                    value={responsable}
                    onChange={(e) => setResponsable(e.target.value)}
                    placeholder="Nombre del auxiliar / supervisor"
                    className="kn-field w-full px-3 py-2 text-xs bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Fecha programada
                  </label>
                  <input
                    type="date"
                    value={fechaProgramada}
                    onChange={(e) => setFechaProgramada(e.target.value)}
                    className="kn-field w-full px-3 py-2 text-xs font-mono bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Turno</label>
                  <select
                    value={turno}
                    onChange={(e) => setTurno(e.target.value as TurnoConteo)}
                    className="kn-field w-full px-3 py-2 text-xs bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                  >
                    <option value="Mañana">Mañana</option>
                    <option value="Tarde">Tarde</option>
                    <option value="Noche">Noche</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Motivo</label>
                  <input
                    type="text"
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                    className="kn-field w-full px-3 py-2 text-xs bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Saldo Swiftlog
                  </label>
                  <input
                    type="number"
                    value={saldoSwiftlog}
                    onChange={(e) => setSaldoSwiftlog(Number(e.target.value) || 0)}
                    className="kn-field w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    1er Conteo
                  </label>
                  <input
                    type="number"
                    value={conteo1}
                    onChange={(e) => setConteo1(Number(e.target.value) || 0)}
                    className="kn-field w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    2do Conteo (opcional)
                  </label>
                  <input
                    type="number"
                    value={conteo2}
                    onChange={(e) => setConteo2(e.target.value)}
                    placeholder="Vacío si no hubo"
                    className="kn-field w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Talla / DIV
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={talla}
                      onChange={(e) => setTalla(e.target.value)}
                      placeholder="Talla"
                      className="kn-field w-full px-2.5 py-2 text-xs font-mono bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                    />
                    <input
                      type="text"
                      value={div}
                      onChange={(e) => setDiv(e.target.value)}
                      placeholder="DIV"
                      className="kn-field w-full px-2.5 py-2 text-xs font-mono bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Instrucciones para el conteo en piso
                </label>
                <input
                  type="text"
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  placeholder="Ej. Validar cajas cerradas en nivel superior o revisar ubicación contigua..."
                  className="kn-field w-full px-3 py-2 text-xs bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                />
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    onClearPrefill();
                    setFormOpen(false);
                  }}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-md"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="kn-btn-primary px-5 py-2 text-xs font-medium text-white bg-[#003366] hover:bg-[#00468B] rounded-md disabled:opacity-60"
                >
                  {submitting
                    ? 'Guardando...'
                    : isAuthenticated
                    ? 'Guardar en BD compartida'
                    : 'Iniciar sesión y guardar'}
                </button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>
      </div>

      {/* Filtros de tabla */}
      <div className="bg-white border border-[#D6E4F0] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar ubicación, SKU, responsable o motivo..."
            className="kn-field w-full pl-9 pr-3 py-2 text-sm bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#EFF6FC] rounded-md">
          {(['Todos', 'Programado', 'En proceso', 'Contado', 'Cerrado'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setEstadoFilter(st)}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                estadoFilter === st
                  ? 'bg-white text-[#002B5C] shadow-xs'
                  : 'text-slate-600 hover:text-[#002B5C]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Tabla de conteos programados */}
      <div className="bg-white border border-[#D6E4F0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#EFF6FC] border-b border-[#D6E4F0] text-[#003366] font-semibold">
                <th className="py-2.5 px-3 text-left">Ubicación</th>
                <th className="py-2.5 px-3 text-left">SKU</th>
                <th className="py-2.5 px-3 text-left">Tipo</th>
                <th className="py-2.5 px-3 text-left">Prioridad</th>
                <th className="py-2.5 px-3 text-right">Saldo</th>
                <th className="py-2.5 px-3 text-right">1er</th>
                <th className="py-2.5 px-3 text-right">2do</th>
                <th className="py-2.5 px-3 text-left">3er Conteo</th>
                <th className="py-2.5 px-3 text-right">Dif. 3ro</th>
                <th className="py-2.5 px-3 text-left">Responsable</th>
                <th className="py-2.5 px-3 text-left">Fecha / Turno</th>
                <th className="py-2.5 px-3 text-left">Estado</th>
                <th className="py-2.5 px-3 text-center">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-12 text-center text-slate-500 text-sm">
                    {isAuthenticated
                      ? 'Aún no hay conteos programados. Usa "Programar lote desde alertas" o "Nuevo conteo manual" para comenzar.'
                      : 'Inicia sesión con Google para ver y programar conteos compartidos con todo el equipo.'}
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const dif3 = c.conteo3 !== null ? c.conteo3 - c.saldoSwiftlog : null;
                  const locked = c.estado === 'Cerrado';
                  return (
                    <tr key={c.id} className="hover:bg-[#F5FAFF] transition-colors">
                      <td className="py-2.5 px-3 font-mono font-semibold text-[#002B5C] whitespace-nowrap">
                        {c.ubicacion}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-800 whitespace-nowrap">
                        {c.sku}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                        {c.tipoConteo}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-semibold whitespace-nowrap ${
                          c.prioridad === 'Crítica'
                            ? 'text-red-700'
                            : c.prioridad === 'Alta'
                            ? 'text-red-600'
                            : c.prioridad === 'Media'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {c.prioridad}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                        {fmt(c.saldoSwiftlog)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {fmt(c.conteo1)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                        {c.conteo2 === null ? '—' : fmt(c.conteo2)}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          disabled={locked}
                          defaultValue={c.conteo3 ?? ''}
                          placeholder="Digitar"
                          onBlur={(e) => {
                            const raw = e.target.value.trim();
                            const nextVal = raw === '' ? null : Number(raw);
                            if (nextVal !== c.conteo3) {
                              onUpdateConteo(c.id, {
                                conteo3: nextVal,
                                estado: nextVal !== null && c.estado === 'Programado' ? 'Contado' : c.estado,
                              });
                            }
                          }}
                          className="kn-field w-20 px-2 py-1 text-xs font-mono tabular-nums bg-[#F8FBFF] border border-[#CBDCEB] rounded disabled:opacity-60"
                        />
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                          dif3 === null
                            ? 'text-slate-400'
                            : dif3 < 0
                            ? 'text-red-600'
                            : dif3 > 0
                            ? 'text-emerald-700'
                            : 'text-slate-700'
                        }`}
                      >
                        {dif3 === null ? '—' : fmtSigned(dif3)}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          disabled={locked}
                          defaultValue={c.responsable}
                          placeholder="Asignar..."
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (val !== c.responsable) {
                              onUpdateConteo(c.id, { responsable: val });
                            }
                          }}
                          className="kn-field w-32 px-2 py-1 text-xs bg-[#F8FBFF] border border-[#CBDCEB] rounded disabled:opacity-60"
                        />
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                        {c.fechaProgramada} · {c.turno}
                      </td>
                      <td className="py-2 px-3">
                        <select
                          aria-label={`Estado conteo ${c.sku}`}
                          value={c.estado}
                          onChange={(e) =>
                            onUpdateConteo(c.id, { estado: e.target.value as EstadoConteo })
                          }
                          className="kn-field px-2 py-1 text-xs bg-white border border-[#CBDCEB] rounded text-[#002B5C]"
                        >
                          <option value="Programado">Programado</option>
                          <option value="En proceso">En proceso</option>
                          <option value="Contado">Contado</option>
                          <option value="Cerrado">Cerrado</option>
                        </select>
                      </td>
                      <td className="py-2 px-3 text-center">
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() => onDeleteConteo(c.id)}
                          className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 transition-colors"
                          title="Eliminar programación"
                          aria-label="Eliminar programación"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
