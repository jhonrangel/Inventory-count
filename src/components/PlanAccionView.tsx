import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CalendarPlus, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { getPlanRowReasonCode } from '../engine/conciliador';
import {
  Clasificacion,
  EstadoAccion,
  ORDEN_CLASES,
  PlanAccionRow,
  Prioridad,
  ReasonCode,
} from '../engine/types';
import { PrefillConteo } from './ConteosView';

interface PlanAccionViewProps {
  plan: PlanAccionRow[];
  initialClasificacion?: Clasificacion | 'Todas';
  initialReasonCode?: ReasonCode | 'Todos';
  onUpdateRow: (
    id: number,
    patch: Partial<Pick<PlanAccionRow, 'estado' | 'responsable' | 'observaciones'>>
  ) => void;
  onScheduleConteo?: (prefill: PrefillConteo) => void;
}

const PAGE_SIZE = 50;

const NOVELTY_REASONS: Array<Exclude<ReasonCode, 'Sin Diferencia'>> = [
  'Cambio Ubicación',
  'Cruce de Tallas Neg',
  'Cruce de Tallas Pos',
  'Faltante',
  'Sobrante',
];

const fmt = (n: number) => n.toLocaleString('es-CO');
const fmtSigned = (n: number) => (n > 0 ? `+${fmt(n)}` : fmt(n));

export const PlanAccionView: React.FC<PlanAccionViewProps> = ({
  plan,
  initialClasificacion = 'Todas',
  initialReasonCode = 'Todos',
  onUpdateRow,
  onScheduleConteo,
}) => {
  const [search, setSearch] = useState('');
  const [reasonFilter, setReasonFilter] = useState<ReasonCode | 'Todos'>(initialReasonCode);
  const [prioridad, setPrioridad] = useState<Prioridad | 'Todas'>('Todas');
  const [clasificacion, setClasificacion] = useState<Clasificacion | 'Todas'>(initialClasificacion);
  const [estadoFilter, setEstadoFilter] = useState<EstadoAccion | 'Todos'>('Todos');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plan.filter((p) => {
      const rc = getPlanRowReasonCode(p);
      if (reasonFilter !== 'Todos' && rc !== reasonFilter) return false;
      if (prioridad !== 'Todas' && p.prioridad !== prioridad) return false;
      if (clasificacion !== 'Todas' && p.clasificacion !== clasificacion) return false;
      if (estadoFilter !== 'Todos' && p.estado !== estadoFilter) return false;
      if (!q) return true;
      return (
        p.sku.toLowerCase().includes(q) ||
        p.ubicacion.toLowerCase().includes(q) ||
        p.articulo.toLowerCase().includes(q) ||
        rc.toLowerCase().includes(q) ||
        p.accion.toLowerCase().includes(q) ||
        p.contraparte.toLowerCase().includes(q) ||
        String(p.filaBase).includes(q)
      );
    });
  }, [plan, search, reasonFilter, prioridad, clasificacion, estadoFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage]
  );

  const counts = useMemo(() => {
    let ejec = 0;
    let proc = 0;
    let pend = 0;
    for (const p of plan) {
      if (p.estado === 'Ejecutado') ejec++;
      else if (p.estado === 'En proceso') proc++;
      else if (p.estado === 'Pendiente') pend++;
    }
    return { ejec, proc, pend };
  }, [plan]);

  const selectedRow = useMemo(
    () => (selectedId !== null ? plan.find((p) => p.id === selectedId) ?? null : null),
    [plan, selectedId]
  );

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="kn-card-3d rounded-xl p-4 space-y-3 bg-white">
        {/* Filtro rápido por los 5 Reason Codes con novedad */}
        <div className="flex flex-wrap items-center gap-1.5 pb-3 border-b border-slate-100">
          <span className="text-xs font-semibold text-[#002B5C] mr-1">Reason Code:</span>
          <button
            type="button"
            onClick={() => {
              setReasonFilter('Todos');
              setPage(1);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              reasonFilter === 'Todos'
                ? 'bg-[#003366] text-white border-[#003366]'
                : 'bg-white text-[#003366] border-[#CBDCEB] hover:bg-[#EFF6FC]'
            }`}
          >
            Todos ({fmt(plan.length)})
          </button>
          {NOVELTY_REASONS.map((rc) => {
            const count = plan.filter((p) => getPlanRowReasonCode(p) === rc).length;
            return (
              <button
                key={rc}
                type="button"
                onClick={() => {
                  setReasonFilter(rc);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  reasonFilter === rc
                    ? 'bg-[#003366] text-white border-[#003366]'
                    : 'bg-white text-[#003366] border-[#CBDCEB] hover:bg-[#EFF6FC]'
                }`}
              >
                {rc} <span className="font-mono tabular-nums opacity-80">({fmt(count)})</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-[#00529B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar SKU, ubicación, artículo, Reason Code o acción..."
              className="kn-field w-full pl-9 pr-3 py-2 text-sm bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#EFF6FC] rounded-md">
              {(['Todas', 'Alta', 'Media', 'Baja'] as const).map((pr) => (
                <button
                  key={pr}
                  type="button"
                  onClick={() => {
                    setPrioridad(pr);
                    setPage(1);
                  }}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    prioridad === pr
                      ? 'bg-white text-[#002B5C] shadow-xs'
                      : 'text-slate-600 hover:text-[#002B5C]'
                  }`}
                >
                  {pr}
                </button>
              ))}
            </div>

            <select
              aria-label="Filtrar por clasificación detallada"
              value={clasificacion}
              onChange={(e) => {
                setClasificacion(e.target.value as Clasificacion | 'Todas');
                setPage(1);
              }}
              className="kn-field px-3 py-1.5 text-xs font-medium bg-[#F8FBFF] border border-[#CBDCEB] rounded-md text-[#002B5C]"
            >
              <option value="Todas">Detalle técnico (todas)</option>
              {ORDEN_CLASES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por estado"
              value={estadoFilter}
              onChange={(e) => {
                setEstadoFilter(e.target.value as EstadoAccion | 'Todos');
                setPage(1);
              }}
              className="kn-field px-3 py-1.5 text-xs font-medium bg-[#F8FBFF] border border-[#CBDCEB] rounded-md text-[#002B5C]"
            >
              <option value="Todos">Todos los estados</option>
              <option value="Pendiente">Pendiente</option>
              <option value="En proceso">En proceso</option>
              <option value="Ejecutado">Ejecutado</option>
              <option value="Rechazado">Rechazado</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
            <span>{fmt(filtered.length)} acciones mostradas</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700">{fmt(counts.ejec)} ejecutadas</span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-700">{fmt(counts.proc)} en proceso</span>
            <span aria-hidden="true">·</span>
            <span>{fmt(counts.pend)} pendientes</span>
          </div>
          {(search ||
            reasonFilter !== 'Todos' ||
            prioridad !== 'Todas' ||
            clasificacion !== 'Todas' ||
            estadoFilter !== 'Todos') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setReasonFilter('Todos');
                setPrioridad('Todas');
                setClasificacion('Todas');
                setEstadoFilter('Todos');
                setPage(1);
              }}
              className="text-[#00529B] hover:text-[#002B5C] font-medium whitespace-nowrap"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {/* Main Ledger + Optional Detail Side Drawer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div
          className={`kn-card-3d rounded-xl overflow-hidden bg-white ${
            selectedRow ? 'xl:col-span-8' : 'xl:col-span-12'
          }`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#EFF6FC] border-b border-[#D6E4F0] text-[#003366] font-semibold">
                  <th className="py-2.5 px-3 text-right">ID</th>
                  <th className="py-2.5 px-3 text-left">Ubicación</th>
                  <th className="py-2.5 px-3 text-left">SKU</th>
                  <th className="py-2.5 px-3 text-left">Talla</th>
                  <th className="py-2.5 px-3 text-right">Saldo</th>
                  <th className="py-2.5 px-3 text-right">Def.</th>
                  <th className="py-2.5 px-3 text-left">Reason Code</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3 text-right">Ajuste</th>
                  <th className="py-2.5 px-3 text-left">Prioridad</th>
                  <th className="py-2.5 px-3 text-left">Acción a ejecutar</th>
                  <th className="py-2.5 px-3 text-left">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-12 text-center text-slate-500 text-sm">
                      No hay acciones que coincidan con los filtros actuales.
                    </td>
                  </tr>
                ) : (
                  pageRows.map((row) => {
                    const isSelected = row.id === selectedId;
                    const rc = getPlanRowReasonCode(row);
                    return (
                      <tr
                        key={row.id}
                        onClick={() => setSelectedId(isSelected ? null : row.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#E6F1FC]' : 'hover:bg-[#F5FAFF]'
                        }`}
                      >
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                          {row.id}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-[#002B5C] whitespace-nowrap">
                          {row.ubicacion}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-800 whitespace-nowrap">
                          {row.sku}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                          {row.talla}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                          {fmt(row.saldo)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                          {fmt(row.definitivo)}
                        </td>
                        <td
                          className={`py-2.5 px-3 font-semibold whitespace-nowrap ${
                            rc === 'Faltante'
                              ? 'text-red-600'
                              : rc === 'Sobrante'
                              ? 'text-amber-700'
                              : 'text-[#00529B]'
                          }`}
                        >
                          {rc}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                            row.qtyCubierta < 0
                              ? 'text-red-600'
                              : row.qtyCubierta > 0
                              ? 'text-emerald-700'
                              : 'text-slate-700'
                          }`}
                        >
                          {fmtSigned(row.qtyCubierta)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#002B5C]">
                          {fmtSigned(row.ajusteSwiftlog)}
                        </td>
                        <td
                          className={`py-2.5 px-3 font-semibold whitespace-nowrap ${
                            row.prioridad === 'Alta'
                              ? 'text-red-600'
                              : row.prioridad === 'Media'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {row.prioridad}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 max-w-xs truncate" title={row.accion}>
                          {row.accion}
                        </td>
                        <td className="py-2 px-3" onClick={(e) => e.stopPropagation()}>
                          <select
                            aria-label={`Estado acción ${row.id}`}
                            value={row.estado}
                            onChange={(e) =>
                              onUpdateRow(row.id, { estado: e.target.value as EstadoAccion })
                            }
                            className="kn-field px-2 py-1 text-xs bg-white border border-[#CBDCEB] rounded text-[#002B5C]"
                          >
                            <option value="Pendiente">Pendiente</option>
                            <option value="En proceso">En proceso</option>
                            <option value="Ejecutado">Ejecutado</option>
                            <option value="Rechazado">Rechazado</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="px-4 py-3 border-t border-[#D6E4F0] flex items-center justify-between text-xs text-slate-600">
              <span className="font-mono tabular-nums">
                Página {safePage} de {totalPages} · Filas {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filtered.length)} de {fmt(filtered.length)}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 border border-[#CBDCEB] rounded hover:bg-[#EFF6FC] disabled:opacity-40"
                  aria-label="Página anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 border border-[#CBDCEB] rounded hover:bg-[#EFF6FC] disabled:opacity-40"
                  aria-label="Página siguiente"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Detail Drawer */}
        <AnimatePresence>
          {selectedRow && (
            <motion.aside
              key={selectedRow.id}
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="xl:col-span-4 kn-card-3d rounded-xl p-5 space-y-4 bg-white"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <p className="text-xs text-[#00529B] font-mono tabular-nums">
                    Acción #{selectedRow.id} · Fila Base {selectedRow.filaBase} ·{' '}
                    {getPlanRowReasonCode(selectedRow)}
                  </p>
                  <h3 className="text-base font-semibold text-[#002B5C] mt-0.5 font-mono">
                    {selectedRow.sku} · {selectedRow.ubicacion}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded"
                  aria-label="Cerrar detalle"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2 text-center py-2.5 bg-[#EFF6FC] rounded-md border border-[#D6E4F0]">
                <div>
                  <p className="text-[11px] text-slate-500">Saldo</p>
                  <p className="text-sm font-mono tabular-nums font-semibold text-[#002B5C]">
                    {fmt(selectedRow.saldo)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">1er Conteo</p>
                  <p className="text-sm font-mono tabular-nums font-semibold text-[#002B5C]">
                    {fmt(selectedRow.conteo1)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">2do Conteo</p>
                  <p className="text-sm font-mono tabular-nums font-semibold text-[#002B5C]">
                    {selectedRow.conteo2 === null ? '—' : fmt(selectedRow.conteo2)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Definitivo</p>
                  <p className="text-sm font-mono tabular-nums font-semibold text-[#002B5C]">
                    {fmt(selectedRow.definitivo)}
                  </p>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <p className="font-semibold text-[#002B5C]">Acción a ejecutar en Swiftlog</p>
                  <p className="mt-1 text-slate-800 leading-relaxed">{selectedRow.accion}</p>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <p className="text-slate-500">Reason Code / Tipo</p>
                    <p className="font-medium text-slate-900 mt-0.5">
                      {getPlanRowReasonCode(selectedRow)} · {selectedRow.tipoSwiftlog}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Ajuste neto</p>
                    <p className="font-mono tabular-nums font-semibold text-[#002B5C] mt-0.5">
                      {fmtSigned(selectedRow.ajusteSwiftlog)} und
                    </p>
                  </div>
                </div>

                {selectedRow.contraparte && (
                  <div className="pt-2 border-t border-slate-100">
                    <p className="text-slate-500">Contraparte</p>
                    <p className="font-mono text-slate-800 mt-0.5">{selectedRow.contraparte}</p>
                  </div>
                )}

                {selectedRow.validacionPrevia && (
                  <div className="pt-2 border-t border-slate-100">
                    <p className="text-amber-700 font-semibold">Validación previa</p>
                    <p className="text-slate-700 mt-0.5 leading-relaxed">
                      {selectedRow.validacionPrevia}
                    </p>
                  </div>
                )}

                {selectedRow.alertas && (
                  <div className="pt-2 border-t border-slate-100">
                    <p className="text-red-600 font-semibold">Alerta en línea</p>
                    <p className="text-slate-700 mt-0.5">{selectedRow.alertas}</p>
                  </div>
                )}
              </div>

              {onScheduleConteo && (
                <button
                  type="button"
                  onClick={() =>
                    onScheduleConteo({
                      ubicacion: selectedRow.ubicacion,
                      sku: selectedRow.sku,
                      articulo: selectedRow.articulo,
                      talla: selectedRow.talla,
                      div: selectedRow.div,
                      tipoConteo: '3er Conteo',
                      motivo: selectedRow.clasificacion,
                      prioridad: selectedRow.prioridad,
                      saldoSwiftlog: selectedRow.saldo,
                      conteo1: selectedRow.conteo1,
                      conteo2: selectedRow.conteo2,
                      notas: selectedRow.validacionPrevia || selectedRow.accion,
                    })
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#003366] bg-[#EFF6FC] hover:bg-[#003366] hover:text-white border border-[#BFDBFE] rounded-md transition-colors"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  Programar 3er conteo para esta ubicación
                </button>
              )}

              <div className="space-y-2.5 pt-3 border-t border-[#D6E4F0]">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Estado</label>
                  <select
                    value={selectedRow.estado}
                    onChange={(e) =>
                      onUpdateRow(selectedRow.id, { estado: e.target.value as EstadoAccion })
                    }
                    className="kn-field w-full px-3 py-1.5 text-xs bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                  >
                    <option value="Pendiente">Pendiente</option>
                    <option value="En proceso">En proceso</option>
                    <option value="Ejecutado">Ejecutado</option>
                    <option value="Rechazado">Rechazado</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Responsable
                  </label>
                  <input
                    type="text"
                    value={selectedRow.responsable}
                    onChange={(e) => onUpdateRow(selectedRow.id, { responsable: e.target.value })}
                    placeholder="Nombre del analista o auxiliar..."
                    className="kn-field w-full px-3 py-1.5 text-xs bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Observaciones
                  </label>
                  <textarea
                    rows={2}
                    value={selectedRow.observaciones}
                    onChange={(e) =>
                      onUpdateRow(selectedRow.id, { observaciones: e.target.value })
                    }
                    placeholder="Soporte, ticket Swiftlog o nota de reconteo..."
                    className="kn-field w-full px-3 py-1.5 text-xs bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                  />
                </div>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
