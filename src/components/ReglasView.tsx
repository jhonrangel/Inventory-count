import React, { useState } from 'react';
import { Check, Copy, Download, Terminal } from 'lucide-react';
import { descargarPythonScript } from '../engine/excelExport';

interface ReglasViewProps {
  umbral: number;
  onChangeUmbral: (next: number) => void;
}

const ROADMAP_STEPS = [
  {
    step: '1',
    title: 'Resolver alertas bloqueantes antes de ajustar',
    detail:
      'Atender SIN_2DO_CONTEO (169 líneas / 3.316 und, prioridad 1X.10.D SKU IG3756640), 3ER_CONTEO_RECOMENDADO (46 líneas) y 2DO_CONTEO_IGNORADO (41 líneas). Cambian el físico definitivo.',
  },
  {
    step: '2',
    title: 'Re-ejecutar conciliación con reconteos digitados',
    detail:
      'Cargar el archivo actualizado aquí o correr python conciliador_inventario.py tu_archivo.xlsx --umbral 5 para recalcular todo el cuadre.',
  },
  {
    step: '3',
    title: 'Ejecutar cambios de ubicación en Swiftlog',
    detail:
      'Mover unidades entre ubicaciones del mismo SKU (hoja Cambios_Ubicacion). Priorizar traslados en el mismo pasillo. No generan ajuste de inventario.',
  },
  {
    step: '4',
    title: 'Gestionar líneas justificadas con soporte',
    detail:
      'QI (traslado desde ubicación QI), Cierre de Q (validar ingreso en documento de cierre sin ajustar) y Novedad Cíclico (ajuste positivo con soporte del cíclico).',
  },
  {
    step: '5',
    title: 'Aplicar cruces de talla por artículo',
    detail:
      'Ejecutar ajuste negativo (−) y positivo (+) compensado por cada par de tallas del mismo artículo (6 primeros caracteres del SKU) con neto 0.',
  },
  {
    step: '6',
    title: 'Validar y ajustar faltantes y sobrantes',
    detail:
      'Ejecutar validaciones previas (ubicaciones contiguas, QI, devoluciones, recibos) y aplicar ajuste según prioridad Alta, Media o Baja.',
  },
  {
    step: '7',
    title: 'Verificar cuadre final en Resumen',
    detail:
      'Confirmar que Cuadre = OK, Cruces = OK y Traslados = OK, y marcar Estado = Ejecutado en el Plan de Acción.',
  },
];

const SUPUESTOS = [
  {
    id: 'umbral',
    title: 'Umbral de 5 und para 3er conteo',
    detail:
      'Al no haber costos en la Base, el umbral es en unidades. Puedes ajustarlo arriba o con --umbral en la línea de comandos.',
  },
  {
    id: 'cierre_q',
    title: 'Cierre de Q sin orden de ajuste',
    detail:
      'Igual que el manejo manual (Qty Ajustar vacío), no se ordena ajuste asumiendo que el cierre ya ingresa esas unidades al sistema.',
  },
  {
    id: 'cruce_justificado',
    title: 'No cruzar sobrantes justificados con faltantes',
    detail:
      'Si un artículo (ej. IP8282) tiene un faltante y un sobrante justificado por Cierre de Q, no se cruzan automáticamente; queda en alerta POSIBLE_CRUCE_JUSTIFICADO.',
  },
  {
    id: 'unidad_justificada',
    title: 'Unidad Justificada cubre toda la diferencia positiva',
    detail:
      'Como la columna "Unidad Justificada" viene vacía, se asume que la justificación cubre el 100 % de la diferencia positiva de esa línea.',
  },
];

export const ReglasView: React.FC<ReglasViewProps> = ({ umbral, onChangeUmbral }) => {
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const [confirmedSupuestos, setConfirmedSupuestos] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  const cliCommand = `python conciliador_inventario.py tu_archivo.xlsx --umbral ${umbral}`;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(cliCommand);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-8">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="kn-card lg:col-span-5 bg-white border border-[#D6E4F0] rounded-lg p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#002B5C]">Parámetro de auditoría (--umbral)</h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Los faltantes o sobrantes con cantidad igual o superior al umbral pasan a prioridad Alta y generan alerta <span className="font-mono">DIFERENCIA_GRANDE</span>.
            </p>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <label htmlFor="umbral-input" className="text-xs font-medium text-slate-700">
              Umbral (unidades):
            </label>
            <div className="inline-flex items-center border border-[#CBDCEB] rounded-md overflow-hidden bg-[#F8FBFF]">
              <button
                type="button"
                onClick={() => onChangeUmbral(Math.max(1, umbral - 1))}
                className="px-3 py-1.5 text-sm font-medium bg-[#EFF6FC] hover:bg-[#DFEEFB] text-[#002B5C]"
              >
                −
              </button>
              <input
                id="umbral-input"
                type="number"
                min={1}
                max={500}
                value={umbral}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  if (!Number.isNaN(val) && val >= 1) onChangeUmbral(val);
                }}
                className="kn-field w-16 text-center py-1.5 text-sm font-mono tabular-nums font-semibold text-[#002B5C]"
              />
              <button
                type="button"
                onClick={() => onChangeUmbral(umbral + 1)}
                className="px-3 py-1.5 text-sm font-medium bg-[#EFF6FC] hover:bg-[#DFEEFB] text-[#002B5C]"
              >
                +
              </button>
            </div>
            {umbral !== 5 && (
              <button
                type="button"
                onClick={() => onChangeUmbral(5)}
                className="text-xs text-[#00529B] hover:text-[#002B5C] font-medium"
              >
                Restaurar (5)
              </button>
            )}
          </div>
        </div>

        <div className="kn-card lg:col-span-7 bg-white border border-[#D6E4F0] rounded-lg p-6 flex flex-col justify-between space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#002B5C]">Ejecución repetible en Python</h2>
            <p className="text-xs text-slate-600 mt-1">
              Después de digitar los reconteos en la hoja Base, vuelve a correr el programa desde terminal o carga el archivo aquí arriba.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#002B5C] text-slate-100 px-4 py-3 rounded-md font-mono text-xs">
            <div className="flex items-center gap-2 overflow-x-auto">
              <Terminal className="w-4 h-4 text-sky-300 shrink-0" />
              <span className="whitespace-nowrap">{cliCommand}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#003E7E] hover:bg-[#00529B] rounded text-xs text-white transition-colors whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copiado' : 'Copiar'}
              </button>
              <button
                type="button"
                onClick={descargarPythonScript}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#0066B2] hover:bg-[#0077CC] rounded text-xs text-white transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                conciliador_inventario.py
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="kn-card lg:col-span-7 bg-white border border-[#D6E4F0] rounded-lg p-6">
          <h2 className="text-base font-semibold text-[#002B5C] pb-3 border-b border-slate-100">
            Hoja de ruta operativa (en qué orden ejecutar)
          </h2>
          <ol className="divide-y divide-slate-100 mt-2">
            {ROADMAP_STEPS.map((item) => {
              const checked = !!checkedSteps[item.step];
              return (
                <li key={item.step} className="py-3.5 flex items-start gap-3">
                  <input
                    id={`step-${item.step}`}
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setCheckedSteps((prev) => ({ ...prev, [item.step]: e.target.checked }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-[#CBDCEB] text-[#00529B] focus:ring-[#00529B]"
                  />
                  <label htmlFor={`step-${item.step}`} className="cursor-pointer flex-1">
                    <span
                      className={`text-sm font-medium block ${
                        checked ? 'line-through text-slate-400' : 'text-[#002B5C]'
                      }`}
                    >
                      0{item.step}. {item.title}
                    </span>
                    <span className="text-xs text-slate-600 mt-1 block leading-relaxed">
                      {item.detail}
                    </span>
                  </label>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="kn-card-3d rounded-xl p-6">
            <h2 className="text-base font-semibold text-[#002B5C] pb-3 border-b border-slate-100">
              Supuestos que debes confirmar
            </h2>
            <div className="divide-y divide-slate-100 mt-2">
              {SUPUESTOS.map((sup) => {
                const ok = !!confirmedSupuestos[sup.id];
                return (
                  <div key={sup.id} className="py-3 flex items-start gap-3">
                    <input
                      id={`sup-${sup.id}`}
                      type="checkbox"
                      checked={ok}
                      onChange={(e) =>
                        setConfirmedSupuestos((prev) => ({ ...prev, [sup.id]: e.target.checked }))
                      }
                      className="mt-0.5 h-4 w-4 rounded border-[#CBDCEB] text-[#00529B] focus:ring-[#00529B]"
                    />
                    <label htmlFor={`sup-${sup.id}`} className="cursor-pointer">
                      <span className="text-sm font-medium text-[#002B5C] block">{sup.title}</span>
                      <span className="text-xs text-slate-600 mt-0.5 block leading-relaxed">
                        {sup.detail}
                      </span>
                    </label>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="kn-card-3d rounded-xl p-6">
            <h2 className="text-base font-semibold text-[#002B5C] pb-3 border-b border-slate-100">
              Orden de prioridad de clasificación
            </h2>
            <dl className="space-y-2.5 mt-3 text-xs text-slate-700 leading-relaxed">
              <div>
                <dt className="font-semibold text-[#002B5C]">1. Justificadas</dt>
                <dd>QI, Cierre de Q y Novedad Cíclico según columna Justificación (no participan en cruces).</dd>
              </div>
              <div>
                <dt className="font-semibold text-[#002B5C]">2. Cambio de ubicación</dt>
                <dd>Mismo SKU con una ubicación (−) y otra (+), priorizando el mismo pasillo.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[#002B5C]">3. Cruce de talla</dt>
                <dd>Mismo artículo (6 primeros caracteres del SKU), distinta talla, una línea (−) y otra (+).</dd>
              </div>
              <div>
                <dt className="font-semibold text-[#002B5C]">4. Faltante o sobrante</dt>
                <dd>Remanente no cruzado. Cantidad ≥ {umbral} und o conteos en conflicto piden 3er conteo.</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>
    </div>
  );
};
