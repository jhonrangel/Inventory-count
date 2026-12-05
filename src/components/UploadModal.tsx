import React, { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronDown, FileSpreadsheet, RotateCcw, Upload, X } from 'lucide-react';

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultHoja: string;
  defaultFilaEncabezado: number;
  defaultUmbral: number;
  isSnapshotActive: boolean;
  isAuthenticated: boolean;
  onProcessFile: (
    file: File,
    opts: { hoja: string; filaEncabezado: number; umbral: number; autoDetect?: boolean }
  ) => Promise<void>;
  onResetSnapshot: () => void;
}

export const UploadModal: React.FC<UploadModalProps> = ({
  isOpen,
  onClose,
  defaultHoja,
  defaultFilaEncabezado,
  defaultUmbral,
  isSnapshotActive,
  isAuthenticated,
  onProcessFile,
  onResetSnapshot,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [hoja, setHoja] = useState(defaultHoja);
  const [filaEncabezado, setFilaEncabezado] = useState(defaultFilaEncabezado);
  const [umbral, setUmbral] = useState(defaultUmbral);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setError(null);
    setLoading(true);
    try {
      await onProcessFile(file, {
        hoja,
        filaEncabezado,
        umbral,
        autoDetect: !showAdvanced,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo procesar el archivo Excel.');
    } finally {
      setLoading(false);
    }
  };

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
          aria-labelledby="upload-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white border border-[#BFDBFE] rounded-xl max-w-lg w-full p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="upload-modal-title" className="text-base font-semibold text-[#002B5C]">
                  Subir Excel de inventario (.xlsx)
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {isAuthenticated
                    ? 'Detecta las columnas automáticamente, calcula los 6 Reason Codes y lo guarda en la BD compartida.'
                    : 'Detecta las columnas automáticamente y calcula los 6 Reason Codes al instante.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
                aria-label="Cerrar ventana"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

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
                if (f) handleFile(f);
              }}
              onClick={() => inputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
                dragging
                  ? 'border-[#00529B] bg-[#EFF6FC] scale-[1.01]'
                  : 'border-[#BFDBFE] hover:border-[#00529B] bg-[#F8FBFF]'
              }`}
            >
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.xlsm,.xls"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                }}
              />
              <div className="mx-auto w-12 h-12 rounded-xl bg-white border border-[#BFDBFE] shadow-sm flex items-center justify-center mb-3">
                {loading ? (
                  <FileSpreadsheet className="w-6 h-6 text-[#00529B] animate-pulse" />
                ) : (
                  <Upload className="w-6 h-6 text-[#00529B]" />
                )}
              </div>
              <p className="text-sm font-semibold text-[#002B5C]">
                {loading
                  ? 'Analizando columnas, calculando Reason Codes y guardando...'
                  : 'Arrastra tu archivo Excel aquí o haz clic para seleccionarlo'}
              </p>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                Columnas compatibles: Item, Zona, DIV, Talla, Ubicación, Sku, Articulo, Saldos Swiftlog, Primer Conteo, Diferencia, Segundo Conteo.
              </p>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#00529B] hover:text-[#002B5C]"
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
                />
                {showAdvanced
                  ? 'Ocultar ajustes manuales de lectura'
                  : 'Ajustes avanzados (hoja y fila se detectan solos)'}
              </button>

              {showAdvanced && (
                <div className="grid grid-cols-3 gap-3 mt-3 pt-3 border-t border-slate-100">
                  <div>
                    <label htmlFor="hoja-input" className="block text-xs font-medium text-slate-700 mb-1">
                      Hoja Base
                    </label>
                    <input
                      id="hoja-input"
                      type="text"
                      value={hoja}
                      onChange={(e) => setHoja(e.target.value)}
                      className="kn-field w-full px-3 py-1.5 text-xs bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="fila-enc-input" className="block text-xs font-medium text-slate-700 mb-1">
                      Fila encabezado
                    </label>
                    <input
                      id="fila-enc-input"
                      type="number"
                      min={1}
                      value={filaEncabezado}
                      onChange={(e) => setFilaEncabezado(Math.max(1, Number(e.target.value) || 1))}
                      className="kn-field w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="umbral-modal-input" className="block text-xs font-medium text-slate-700 mb-1">
                      Umbral (und)
                    </label>
                    <input
                      id="umbral-modal-input"
                      type="number"
                      min={1}
                      value={umbral}
                      onChange={(e) => setUmbral(Math.max(1, Number(e.target.value) || 5))}
                      className="kn-field w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-[#F8FBFF] border border-[#CBDCEB] rounded-md"
                    />
                  </div>
                </div>
              )}
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              {!isSnapshotActive ? (
                <button
                  type="button"
                  onClick={() => {
                    onResetSnapshot();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#00529B] hover:text-[#002B5C]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Cargar ejemplo Zona MZ
                </button>
              ) : (
                <span className="text-xs text-slate-500">Mostrando ejemplo Zona MZ</span>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md transition-colors"
              >
                Cancelar
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
