import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { ComparativoManualRow, ConciliacionResult } from '../engine/types';

interface ComparativoViewProps {
  result: ConciliacionResult;
}

const fmt = (n: number) => n.toLocaleString('es-CO');
const fmtSigned = (n: number) => (n > 0 ? `+${fmt(n)}` : fmt(n));

export const ComparativoView: React.FC<ComparativoViewProps> = ({ result }) => {
  const [search, setSearch] = useState('');
  const { comparativo, totales } = result;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return comparativo;
    return comparativo.filter(
      (c: ComparativoManualRow) =>
        c.sku.toLowerCase().includes(q) ||
        c.ubicacion.toLowerCase().includes(q) ||
        c.reasonCodeManual.toLowerCase().includes(q) ||
        c.clasificacionPrograma.toLowerCase().includes(q) ||
        c.observacion.toLowerCase().includes(q)
    );
  }, [comparativo, search]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="kn-card-3d rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Neto hoja &apos;Tabla&apos; manual vs Base</p>
          <p className="mt-2 text-xl font-semibold font-mono tabular-nums text-[#002B5C]">
            {totales.netoManualTabla !== null ? fmtSigned(totales.netoManualTabla) : 'n/d'} vs{' '}
            {fmtSigned(totales.diferenciaNeta)} und
          </p>
          <p className="mt-1.5 text-xs text-slate-600">
            Faltan las 4 und de &quot;Novedad Cíclico 19 Dic&quot; en el consolidado manual.
          </p>
        </div>

        <div className="kn-card-3d rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Unidades positivas sin ajustar (manual)</p>
          <p className="mt-2 text-xl font-semibold font-mono tabular-nums text-amber-700">
            {fmtSigned(totales.difAjusteProgVsManual)} und
          </p>
          <p className="mt-1.5 text-xs text-slate-600">
            11 und de remanente sobrante en cruces Pos/Sobrante + 4 und de Cíclico sin ajuste en Qty Ajustar.
          </p>
        </div>

        <div className="kn-card-3d rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Líneas con clasificación distinta</p>
          <p className="mt-2 text-xl font-semibold font-mono tabular-nums text-[#002B5C]">
            {fmt(comparativo.length)} líneas
          </p>
          <p className="mt-1.5 text-xs text-slate-600">
            Incluye IG0601600 (talla 7−) reclasificado de cruce de talla a cambio de ubicación.
          </p>
        </div>
      </div>

      <div className="bg-white border border-[#D6E4F0] rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-[#00529B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar SKU (ej. IG0601600), ubicación u observación..."
            className="kn-field w-full pl-9 pr-3 py-2 text-sm bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
          />
        </div>
        <div className="text-xs text-[#003366] font-mono tabular-nums">
          {fmt(filtered.length)} diferencias mostradas
        </div>
      </div>

      <div className="bg-white border border-[#D6E4F0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#EFF6FC] border-b border-[#D6E4F0] text-[#003366] font-semibold">
                <th className="py-2.5 px-3 text-right">Fila Base</th>
                <th className="py-2.5 px-3 text-left">Ubicación</th>
                <th className="py-2.5 px-3 text-left">SKU</th>
                <th className="py-2.5 px-3 text-left">Talla</th>
                <th className="py-2.5 px-3 text-right">Dif. línea</th>
                <th className="py-2.5 px-3 text-left">Reason Code MANUAL</th>
                <th className="py-2.5 px-3 text-left">Clasificación PROGRAMA</th>
                <th className="py-2.5 px-3 text-left">Observación técnica</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500 text-sm">
                    Sin diferencias de clasificación contra el trabajo manual.
                  </td>
                </tr>
              ) : (
                filtered.map((c, idx) => (
                  <tr key={`${c.filaBase}-${c.sku}-${idx}`} className="hover:bg-[#F5FAFF] transition-colors">
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                      {c.filaBase}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-[#002B5C] whitespace-nowrap">
                      {c.ubicacion}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-[#002B5C] whitespace-nowrap">
                      {c.sku}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-700">{c.talla}</td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                        c.difLinea < 0 ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {fmtSigned(c.difLinea)}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                      {c.reasonCodeManual}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-[#00529B] whitespace-nowrap">
                      {c.clasificacionPrograma}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 min-w-[300px] leading-relaxed">
                      {c.observacion}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
