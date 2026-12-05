import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { CambioUbicacionPar, CruceTallaPar } from '../engine/types';

interface CambiosUbicacionViewProps {
  pares: CambioUbicacionPar[];
}

interface CrucesTallaViewProps {
  pares: CruceTallaPar[];
}

const fmt = (n: number) => n.toLocaleString('es-CO');

export const CambiosUbicacionView: React.FC<CambiosUbicacionViewProps> = ({ pares }) => {
  const [search, setSearch] = useState('');
  const [pasilloFilter, setPasilloFilter] = useState<'Todos' | 'Sí' | 'No'>('Todos');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pares.filter((p) => {
      if (pasilloFilter !== 'Todos' && p.mismoPasillo !== pasilloFilter) return false;
      if (!q) return true;
      return (
        p.sku.toLowerCase().includes(q) ||
        p.ubicacionOrigen.toLowerCase().includes(q) ||
        p.ubicacionDestino.toLowerCase().includes(q) ||
        p.articulo.toLowerCase().includes(q)
      );
    });
  }, [pares, search, pasilloFilter]);

  const totalUnidades = filtered.reduce((s, p) => s + p.unidadesMover, 0);
  const mismoPasilloCount = pares.filter((p) => p.mismoPasillo === 'Sí').length;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#D6E4F0] rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-[#00529B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar SKU, ubicación origen o destino..."
            className="kn-field w-full pl-9 pr-3 py-2 text-sm bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
          />
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1 p-1 bg-[#EFF6FC] rounded-md">
            {(['Todos', 'Sí', 'No'] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setPasilloFilter(opt)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  pasilloFilter === opt
                    ? 'bg-white text-[#002B5C] shadow-xs'
                    : 'text-slate-600 hover:text-[#002B5C]'
                }`}
              >
                {opt === 'Todos' ? 'Todos los pasillos' : `Mismo pasillo: ${opt}`}
              </button>
            ))}
          </div>
          <div className="text-xs text-[#003366] font-mono tabular-nums whitespace-nowrap">
            {fmt(filtered.length)} traslados · {fmt(totalUnidades)} und · {fmt(mismoPasilloCount)} en mismo pasillo · Neto 0
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#D6E4F0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#EFF6FC] border-b border-[#D6E4F0] text-[#003366] font-semibold">
                <th className="py-2.5 px-3 text-left">SKU</th>
                <th className="py-2.5 px-3 text-left">Talla</th>
                <th className="py-2.5 px-3 text-left">DIV</th>
                <th className="py-2.5 px-3 text-left">Origen (sale)</th>
                <th className="py-2.5 px-3 text-right">Fila</th>
                <th className="py-2.5 px-3 text-left">Destino (entra)</th>
                <th className="py-2.5 px-3 text-right">Fila</th>
                <th className="py-2.5 px-3 text-right">Unidades</th>
                <th className="py-2.5 px-3 text-left">Mismo pasillo</th>
                <th className="py-2.5 px-3 text-left">Acción en Swiftlog (sin ajuste)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((c, idx) => (
                <tr key={`${c.sku}-${c.filaOrigen}-${c.filaDestino}-${idx}`} className="hover:bg-[#F5FAFF] transition-colors">
                  <td className="py-2.5 px-3 font-mono font-semibold text-[#002B5C] whitespace-nowrap">
                    {c.sku}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-700">{c.talla}</td>
                  <td className="py-2.5 px-3 text-slate-600">{c.div}</td>
                  <td className="py-2.5 px-3 font-mono text-red-600 whitespace-nowrap">
                    {c.ubicacionOrigen}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                    {c.filaOrigen}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-emerald-700 whitespace-nowrap">
                    {c.ubicacionDestino}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                    {c.filaDestino}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#002B5C]">
                    {fmt(c.unidadesMover)}
                  </td>
                  <td
                    className={`py-2.5 px-3 font-medium ${
                      c.mismoPasillo === 'Sí' ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {c.mismoPasillo}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">{c.accion}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const CrucesTallaView: React.FC<CrucesTallaViewProps> = ({ pares }) => {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return pares;
    return pares.filter(
      (p) =>
        p.articulo.toLowerCase().includes(q) ||
        p.skuNeg.toLowerCase().includes(q) ||
        p.skuPos.toLowerCase().includes(q) ||
        p.ubicacionNeg.toLowerCase().includes(q) ||
        p.ubicacionPos.toLowerCase().includes(q)
    );
  }, [pares, search]);

  const totalUnidades = filtered.reduce((s, p) => s + p.unidadesCruzadas, 0);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#D6E4F0] rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-[#00529B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar artículo (6 chars), SKU o ubicación..."
            className="kn-field w-full pl-9 pr-3 py-2 text-sm bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
          />
        </div>
        <div className="text-xs text-[#003366] font-mono tabular-nums whitespace-nowrap">
          {fmt(filtered.length)} cruces emparejados · {fmt(totalUnidades)} und cruzadas · Neto artículo = 0
        </div>
      </div>

      <div className="bg-white border border-[#D6E4F0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#EFF6FC] border-b border-[#D6E4F0] text-[#003366] font-semibold">
                <th className="py-2.5 px-3 text-left">Artículo</th>
                <th className="py-2.5 px-3 text-left">DIV</th>
                <th className="py-2.5 px-3 text-left">Talla (−)</th>
                <th className="py-2.5 px-3 text-left">SKU neg.</th>
                <th className="py-2.5 px-3 text-left">Ubicación neg.</th>
                <th className="py-2.5 px-3 text-left">Talla (+)</th>
                <th className="py-2.5 px-3 text-left">SKU pos.</th>
                <th className="py-2.5 px-3 text-left">Ubicación pos.</th>
                <th className="py-2.5 px-3 text-right">Unidades</th>
                <th className="py-2.5 px-3 text-left">Acción compensada</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((c, idx) => (
                <tr key={`${c.articulo}-${c.filaNeg}-${c.filaPos}-${idx}`} className="hover:bg-[#F5FAFF] transition-colors">
                  <td className="py-2.5 px-3 font-mono font-semibold text-[#002B5C]">{c.articulo}</td>
                  <td className="py-2.5 px-3 text-slate-600">{c.div}</td>
                  <td className="py-2.5 px-3 font-mono font-semibold text-red-600">{c.tallaNeg}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-700">{c.skuNeg}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-600">{c.ubicacionNeg}</td>
                  <td className="py-2.5 px-3 font-mono font-semibold text-emerald-700">{c.tallaPos}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-700">{c.skuPos}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-600">{c.ubicacionPos}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#002B5C]">
                    {fmt(c.unidadesCruzadas)}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">{c.accion}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

interface TrasladosYCruceViewProps {
  cambiosUbicacion: CambioUbicacionPar[];
  crucesTalla: CruceTallaPar[];
}

export const TrasladosYCruceView: React.FC<TrasladosYCruceViewProps> = ({
  cambiosUbicacion,
  crucesTalla,
}) => {
  const [tab, setTab] = useState<'ubicacion' | 'talla'>('ubicacion');
  const totalMover = cambiosUbicacion.reduce((s, c) => s + c.unidadesMover, 0);
  const totalCruzar = crucesTalla.reduce((s, c) => s + c.unidadesCruzadas, 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => setTab('ubicacion')}
          className={`kn-card-3d rounded-xl p-5 text-left transition-all ${
            tab === 'ubicacion' ? 'ring-2 ring-[#00529B]' : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-[#002B5C]">
              Cambio Ubicación (Mismo SKU)
            </p>
            <span className="text-xs font-mono tabular-nums font-semibold text-[#00529B]">
              Neto 0 · Sin ajuste
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#002B5C]">
            {fmt(cambiosUbicacion.length)} pares · {fmt(totalMover)} und
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Clic para ver traslados origen → destino en Swiftlog
          </p>
        </button>

        <button
          type="button"
          onClick={() => setTab('talla')}
          className={`kn-card-3d rounded-xl p-5 text-left transition-all ${
            tab === 'talla' ? 'ring-2 ring-[#00529B]' : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-[#002B5C]">
              Cruces de Tallas Neg / Pos (Mismo Artículo)
            </p>
            <span className="text-xs font-mono tabular-nums font-semibold text-[#00529B]">
              Neto 0 por artículo
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#002B5C]">
            {fmt(crucesTalla.length)} pares · {fmt(totalCruzar)} und
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Clic para ver ajustes compensados (−) y (+) por talla
          </p>
        </button>
      </div>

      {tab === 'ubicacion' ? (
        <CambiosUbicacionView pares={cambiosUbicacion} />
      ) : (
        <CrucesTallaView pares={crucesTalla} />
      )}
    </div>
  );
};
