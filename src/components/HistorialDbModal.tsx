import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Cloud, Database, FileSpreadsheet, X } from 'lucide-react';
import { ConciliacionMetaRecord } from '../engine/types';

interface HistorialDbModalProps {
  isOpen: boolean;
  onClose: () => void;
  records: ConciliacionMetaRecord[];
  activeDbId: string | null;
  isAuthenticated: boolean;
  isLoadingDetail: boolean;
  isSavingCurrent: boolean;
  onLogin: () => void;
  onSelectRecord: (rec: ConciliacionMetaRecord) => Promise<void>;
  onSaveCurrentToDb: () => Promise<void>;
}

const fmt = (n: number) => n.toLocaleString('es-CO');
const fmtSigned = (n: number) => (n > 0 ? `+${fmt(n)}` : fmt(n));

export const HistorialDbModal: React.FC<HistorialDbModalProps> = ({
  isOpen,
  onClose,
  records,
  activeDbId,
  isAuthenticated,
  isLoadingDetail,
  isSavingCurrent,
  onLogin,
  onSelectRecord,
  onSaveCurrentToDb,
}) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#001D3D]/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="db-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white border border-[#BFDBFE] rounded-lg max-w-3xl w-full p-6 space-y-5 shadow-xl max-h-[85vh] flex flex-col"
          >
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
              <div>
                <h2 id="db-modal-title" className="text-base font-semibold text-[#002B5C] flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#00529B]" />
                  Archivos Excel guardados en Base de Datos
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Todo el equipo autenticado puede abrir cualquier archivo cargado y ver todas las líneas, cruces y alertas al 100 % de detalle.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
                aria-label="Cerrar historial"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!isAuthenticated ? (
              <div className="py-10 text-center space-y-4">
                <Cloud className="w-10 h-10 text-[#00529B] mx-auto" />
                <div className="space-y-1 max-w-md mx-auto">
                  <p className="text-sm font-semibold text-[#002B5C]">
                    Inicia sesión con Google para consultar y guardar en la BD compartida
                  </p>
                  <p className="text-xs text-slate-500">
                    Al cargar un Excel estando autenticado, queda guardado automáticamente en Firestore para que todo tu equipo lo vea.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onLogin}
                  className="kn-btn-primary px-5 py-2.5 text-xs font-medium text-white bg-[#003366] hover:bg-[#00468B] rounded-md"
                >
                  Iniciar sesión con Google
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-600 font-mono tabular-nums">
                    {fmt(records.length)} conciliaciones disponibles en Firestore
                  </span>
                  <button
                    type="button"
                    disabled={isSavingCurrent}
                    onClick={onSaveCurrentToDb}
                    className="kn-btn-primary px-3.5 py-2 text-xs font-medium text-white bg-[#00529B] hover:bg-[#003E7E] rounded-md disabled:opacity-60 whitespace-nowrap"
                  >
                    {isSavingCurrent ? 'Guardando en BD...' : 'Guardar análisis actual en BD'}
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-slate-100 border border-[#D6E4F0] rounded-lg">
                  {records.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-500">
                      Todavía no hay archivos guardados en la base de datos. Carga un Excel o haz clic en &quot;Guardar análisis actual en BD&quot;.
                    </div>
                  ) : (
                    records.map((rec) => {
                      const isActive = rec.id === activeDbId;
                      return (
                        <div
                          key={rec.id}
                          className={`p-4 flex flex-wrap items-center justify-between gap-4 transition-colors ${
                            isActive ? 'bg-[#EFF6FC]' : 'hover:bg-[#F8FBFF]'
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2">
                              <FileSpreadsheet className="w-4 h-4 text-[#00529B] shrink-0" />
                              <span className="text-sm font-semibold text-[#002B5C] truncate">
                                {rec.sourceName}
                              </span>
                              {isActive && (
                                <span className="text-[11px] font-semibold text-[#00529B]">
                                  · Activo
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 font-mono tabular-nums flex flex-wrap items-center gap-2">
                              <span>{fmt(rec.totales.lineasTotales)} líneas</span>
                              <span aria-hidden="true">·</span>
                              <span>{fmt(rec.totales.lineasConNovedad)} novedades</span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  rec.totales.diferenciaNeta < 0
                                    ? 'text-red-600 font-semibold'
                                    : 'text-emerald-700 font-semibold'
                                }
                              >
                                Dif {fmtSigned(rec.totales.diferenciaNeta)} und
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>Por {rec.createdByName}</span>
                              <span aria-hidden="true">·</span>
                              <span>{new Date(rec.createdAtIso).toLocaleString('es-CO')}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={isLoadingDetail}
                            onClick={async () => {
                              await onSelectRecord(rec);
                              onClose();
                            }}
                            className="px-3.5 py-1.5 text-xs font-medium text-[#003366] bg-white border border-[#BFDBFE] hover:bg-[#003366] hover:text-white rounded-md transition-colors whitespace-nowrap shrink-0"
                          >
                            {isLoadingDetail && isActive ? 'Cargando...' : 'Abrir detalle'}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
