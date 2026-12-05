import React, { useMemo, useState } from 'react';
import { CalendarPlus, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { AlertaControlRow, CodigoAlerta, ResumenAlerta, SeveridadAlerta } from '../engine/types';
import { PrefillConteo } from './ConteosView';

interface AlertasViewProps {
  alertas: AlertaControlRow[];
  resumenAlertas: ResumenAlerta[];
  initialCodigo?: CodigoAlerta | 'Todas';
  umbral: number;
  onScheduleConteo?: (prefill: PrefillConteo) => void;
}

const PAGE_SIZE = 50;
const fmt = (n: number) => n.toLocaleString('es-CO');

const CODIGO_LABELS: Record<CodigoAlerta, string> = {
  SIN_2DO_CONTEO: 'Sin 2do conteo',
  '3ER_CONTEO_RECOMENDADO': '3er conteo',
  '2DO_CONTEO_IGNORADO': '2do ignorado',
  DIFERENCIA_GRANDE: 'Diferencia grande',
  LINEA_DUPLICADA: 'Línea duplicada',
  POSIBLE_CRUCE_JUSTIFICADO: 'Cruce justificado',
};

export const AlertasView: React.FC<AlertasViewProps> = ({
  alertas,
  resumenAlertas,
  initialCodigo = 'Todas',
  umbral,
  onScheduleConteo,
}) => {
  const [codigo, setCodigo] = useState<CodigoAlerta | 'Todas'>(initialCodigo);
  const [severidad, setSeveridad] = useState<SeveridadAlerta | 'Todas'>('Todas');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return alertas.filter((a) => {
      if (codigo !== 'Todas' && a.codigo !== codigo) return false;
      if (severidad !== 'Todas' && a.severidad !== severidad) return false;
      if (!q) return true;
      return (
        a.sku.toLowerCase().includes(q) ||
        a.ubicacion.toLowerCase().includes(q) ||
        a.detalle.toLowerCase().includes(q) ||
        a.codigo.toLowerCase().includes(q) ||
        String(a.filaBase).includes(q)
      );
    });
  }, [alertas, codigo, severidad, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage]
  );

  const sin2doSummary = resumenAlertas.find((r) => r.codigo === 'SIN_2DO_CONTEO');
  const topSin2do = alertas.find((a) => a.codigo === 'SIN_2DO_CONTEO' && a.conteo1 >= 100);

  return (
    <div className="space-y-4">
      {sin2doSummary && sin2doSummary.casos > 0 && (
        <div className="kn-card-3d rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <h2 className="text-sm font-semibold text-[#002B5C]">
              Bloqueante de cierre: {fmt(sin2doSummary.casos)} líneas sin 2do conteo ({fmt(sin2doSummary.unidadesEnJuego ?? 0)} und sin verificar)
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Cuando el 1er conteo no coincide con el saldo y no se digita 2do conteo, la fórmula de Definitivo del Excel deja la línea en 0 y la clasifica como &quot;Sin Diferencia&quot;.
              {topSin2do && (
                <>
                  {' '}El caso de mayor impacto está en{' '}
                  <span className="font-mono font-semibold text-[#002B5C]">{topSin2do.ubicacion}</span> · SKU{' '}
                  <span className="font-mono font-semibold text-[#002B5C]">{topSin2do.sku}</span> con{' '}
                  <span className="font-mono font-semibold text-red-600">{fmt(topSin2do.conteo1)} und</span>.
                </>
              )}
            </p>
          </div>
          {codigo !== 'SIN_2DO_CONTEO' && (
            <button
              type="button"
              onClick={() => {
                setCodigo('SIN_2DO_CONTEO');
                setPage(1);
              }}
              className="kn-btn-primary px-3.5 py-2 text-xs font-medium bg-[#003366] text-white rounded-md hover:bg-[#00468B] whitespace-nowrap shrink-0"
            >
              Filtrar SIN_2DO_CONTEO
            </button>
          )}
        </div>
      )}

      {/* Filtros */}
      <div className="bg-white border border-[#D6E4F0] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-[#00529B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar SKU, ubicación, detalle o fila..."
              className="kn-field w-full pl-9 pr-3 py-2 text-sm bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#EFF6FC] rounded-md">
            {(['Todas', 'Crítica', 'Alta', 'Media'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => {
                  setSeveridad(sev);
                  setPage(1);
                }}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  severidad === sev
                    ? 'bg-white text-[#002B5C] shadow-xs'
                    : 'text-slate-600 hover:text-[#002B5C]'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => {
              setCodigo('Todas');
              setPage(1);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              codigo === 'Todas'
                ? 'bg-[#003366] text-white border-[#003366]'
                : 'bg-white text-[#003366] border-[#CBDCEB] hover:bg-[#EFF6FC]'
            }`}
          >
            Todas ({fmt(alertas.length)})
          </button>
          {resumenAlertas.map((ra) => (
            <button
              key={ra.codigo}
              type="button"
              onClick={() => {
                setCodigo(ra.codigo);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap font-mono tabular-nums ${
                codigo === ra.codigo
                  ? 'bg-[#003366] text-white border-[#003366]'
                  : 'bg-white text-[#003366] border-[#CBDCEB] hover:bg-[#EFF6FC]'
              }`}
            >
              {CODIGO_LABELS[ra.codigo]} ({fmt(ra.casos)})
            </button>
          ))}
        </div>
      </div>

      {/* Tabla de alertas */}
      <div className="bg-white border border-[#D6E4F0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#EFF6FC] border-b border-[#D6E4F0] text-[#003366] font-semibold">
                <th className="py-2.5 px-3 text-left">Código</th>
                <th className="py-2.5 px-3 text-left">Severidad</th>
                <th className="py-2.5 px-3 text-left">Ubicación</th>
                <th className="py-2.5 px-3 text-left">SKU</th>
                <th className="py-2.5 px-3 text-right">Saldo</th>
                <th className="py-2.5 px-3 text-right">1er Conteo</th>
                <th className="py-2.5 px-3 text-right">2do Conteo</th>
                <th className="py-2.5 px-3 text-right">Def.</th>
                <th className="py-2.5 px-3 text-right">Fila</th>
                <th className="py-2.5 px-3 text-left">Detalle (umbral {umbral} und)</th>
                <th className="py-2.5 px-3 text-left">Acción recomendada</th>
                {onScheduleConteo && <th className="py-2.5 px-3 text-center">Programar</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={onScheduleConteo ? 12 : 11} className="py-12 text-center text-slate-500 text-sm">
                    Sin alertas para los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                pageRows.map((a, idx) => (
                  <tr key={`${a.codigo}-${a.filaBase}-${a.sku}-${idx}`} className="hover:bg-[#F5FAFF] transition-colors">
                    <td className="py-2.5 px-3 font-mono text-[#002B5C] whitespace-nowrap">
                      {a.codigo}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-semibold whitespace-nowrap ${
                        a.severidad === 'Crítica'
                          ? 'text-red-700'
                          : a.severidad === 'Alta'
                          ? 'text-red-600'
                          : 'text-amber-700'
                      }`}
                    >
                      {a.severidad}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-[#002B5C] whitespace-nowrap">
                      {a.ubicacion}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-800 whitespace-nowrap">
                      {a.sku}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {fmt(a.saldo)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {fmt(a.conteo1)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {a.conteo2 === null ? '—' : fmt(a.conteo2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {fmt(a.definitivo)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                      {a.filaBase}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 min-w-[240px]">{a.detalle}</td>
                    <td className="py-2.5 px-3 text-slate-600 min-w-[220px]">{a.accionRecomendada}</td>
                    {onScheduleConteo && (
                      <td className="py-2 px-3 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            onScheduleConteo({
                              ubicacion: a.ubicacion,
                              sku: a.sku,
                              articulo: a.sku.slice(0, 6),
                              talla: '',
                              div: a.div,
                              tipoConteo: a.codigo === 'SIN_2DO_CONTEO' ? '2do Conteo' : '3er Conteo',
                              motivo: a.codigo,
                              prioridad: a.severidad,
                              saldoSwiftlog: a.saldo,
                              conteo1: a.conteo1,
                              conteo2: a.conteo2,
                              notas: a.accionRecomendada,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#003366] bg-[#EFF6FC] hover:bg-[#003366] hover:text-white border border-[#BFDBFE] rounded transition-colors whitespace-nowrap"
                        >
                          <CalendarPlus className="w-3 h-3" />
                          3er Conteo
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-[#D6E4F0] flex items-center justify-between text-xs text-slate-600">
            <span className="font-mono tabular-nums">
              Página {safePage} de {totalPages} · {fmt(filtered.length)} alertas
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
    </div>
  );
};
