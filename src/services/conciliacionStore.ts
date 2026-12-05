import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ActionEditRecord,
  AlertaControlRow,
  CambioUbicacionPar,
  ComparativoManualRow,
  ConciliacionMetaRecord,
  ConciliacionResult,
  ConteoProgramadoRecord,
  CruceTallaPar,
  EstadoAccion,
  PlanAccionRow,
} from '../engine/types';
import { buildResumenReasonCodes, getPlanRowReasonCode } from '../engine/conciliador';

const CHUNK_SIZE = 150;

function safeName(user: User): string {
  const raw = (user.displayName || user.email?.split('@')[0] || 'Analista KN').trim();
  return raw.slice(0, 100) || 'Analista KN';
}

function cleanId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj, (_k, v) => (v === undefined ? null : v)));
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

export async function saveConciliacionToDb(
  result: ConciliacionResult,
  user: User
): Promise<string> {
  const conciliacionId = cleanId('conc');
  const path = `conciliaciones/${conciliacionId}`;

  try {
    const chunkPayloads: Array<{
      id: string;
      kind: 'plan' | 'ubicacion' | 'talla' | 'alertas' | 'comparativo';
      chunkIndex: number;
      items: unknown[];
    }> = [];

    const pushChunks = <T,>(
      kind: 'plan' | 'ubicacion' | 'talla' | 'alertas' | 'comparativo',
      arr: T[]
    ) => {
      chunkArray(arr, CHUNK_SIZE).forEach((slice, idx) => {
        chunkPayloads.push({
          id: `${kind}_${idx}`,
          kind,
          chunkIndex: idx,
          items: stripUndefined(slice),
        });
      });
    };

    pushChunks('plan', result.plan);
    pushChunks('ubicacion', result.cambiosUbicacion);
    pushChunks('talla', result.crucesTalla);
    pushChunks('alertas', result.alertas);
    pushChunks('comparativo', result.comparativo);

    const parentRef = doc(db, 'conciliaciones', conciliacionId);
    const parentData = {
      visibility: 'team',
      sourceName: (result.meta.sourceName || 'Inventario.xlsx').slice(0, 180),
      sheetName: (result.meta.sheetName || 'Base').slice(0, 80),
      headerRow: Math.min(100, Math.max(1, result.meta.headerRow || 2)),
      umbral: Math.min(10000, Math.max(1, result.meta.umbral || 5)),
      isSnapshot: Boolean(result.meta.isSnapshot),
      chunkCount: chunkPayloads.length,
      createdByUid: user.uid,
      createdByName: safeName(user),
      totales: stripUndefined(result.totales),
      resumenClases: stripUndefined(result.resumenClases.slice(0, 9)),
      resumenAlertas: stripUndefined(result.resumenAlertas.slice(0, 6)),
      tablaManual: stripUndefined(result.tablaManual),
      avisos: result.avisos.slice(0, 20).map((s) => String(s).slice(0, 250)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    // Primer batch incluye el documento padre + primeros 350 chunks (existsAfter valida el padre atómicamente)
    const firstBatchChunks = chunkPayloads.slice(0, 350);
    const batch1 = writeBatch(db);
    batch1.set(parentRef, parentData);
    for (const ch of firstBatchChunks) {
      const chRef = doc(db, 'conciliaciones', conciliacionId, 'chunks', ch.id);
      batch1.set(chRef, {
        visibility: 'team',
        conciliacionId,
        createdByUid: user.uid,
        kind: ch.kind,
        chunkIndex: ch.chunkIndex,
        items: ch.items,
        createdAt: serverTimestamp(),
      });
    }
    await batch1.commit();

    // Batches adicionales si hubiera más de 350 chunks
    for (let i = 350; i < chunkPayloads.length; i += 350) {
      const slice = chunkPayloads.slice(i, i + 350);
      const b = writeBatch(db);
      for (const ch of slice) {
        const chRef = doc(db, 'conciliaciones', conciliacionId, 'chunks', ch.id);
        b.set(chRef, {
          visibility: 'team',
          conciliacionId,
          createdByUid: user.uid,
          kind: ch.kind,
          chunkIndex: ch.chunkIndex,
          items: ch.items,
          createdAt: serverTimestamp(),
        });
      }
      await b.commit();
    }

    return conciliacionId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeConciliaciones(
  onData: (records: ConciliacionMetaRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'conciliaciones';
  const q = query(collection(db, path), where('visibility', '==', 'team'));
  return onSnapshot(
    q,
    (snap) => {
      const list: ConciliacionMetaRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          visibility: 'team',
          sourceName: String(data.sourceName ?? ''),
          sheetName: String(data.sheetName ?? 'Base'),
          headerRow: Number(data.headerRow ?? 2),
          umbral: Number(data.umbral ?? 5),
          isSnapshot: Boolean(data.isSnapshot),
          chunkCount: Number(data.chunkCount ?? 0),
          createdByUid: String(data.createdByUid ?? ''),
          createdByName: String(data.createdByName ?? ''),
          totales: data.totales,
          resumenClases: Array.isArray(data.resumenClases) ? data.resumenClases : [],
          resumenAlertas: Array.isArray(data.resumenAlertas) ? data.resumenAlertas : [],
          tablaManual: data.tablaManual ?? {},
          avisos: Array.isArray(data.avisos) ? data.avisos : [],
          createdAtIso: tsToIso(data.createdAt),
          updatedAtIso: tsToIso(data.updatedAt),
        };
      });
      list.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function loadConciliacionDetail(
  meta: ConciliacionMetaRecord
): Promise<ConciliacionResult> {
  const path = `conciliaciones/${meta.id}/chunks`;
  try {
    const q = query(collection(db, path), where('visibility', '==', 'team'));
    const snap = await getDocs(q);
    const byKind: Record<string, Array<{ chunkIndex: number; items: unknown[] }>> = {
      plan: [],
      ubicacion: [],
      talla: [],
      alertas: [],
      comparativo: [],
    };
    snap.docs.forEach((d) => {
      const data = d.data();
      const k = String(data.kind ?? '');
      if (k in byKind) {
        byKind[k].push({
          chunkIndex: Number(data.chunkIndex ?? 0),
          items: Array.isArray(data.items) ? data.items : [],
        });
      }
    });

    const mergeKind = <T,>(k: string): T[] =>
      byKind[k]
        .sort((a, b) => a.chunkIndex - b.chunkIndex)
        .flatMap((c) => c.items as T[]);

    const loadedPlan = mergeKind<PlanAccionRow>('plan').map((p) => ({
      ...p,
      reasonCode: getPlanRowReasonCode(p),
    }));

    return {
      meta: {
        sourceName: meta.sourceName,
        isSnapshot: meta.isSnapshot,
        sheetName: meta.sheetName,
        headerRow: meta.headerRow,
        umbral: meta.umbral,
        generatedAt: meta.createdAtIso,
      },
      totales: meta.totales,
      resumenClases: meta.resumenClases,
      resumenReasonCodes: buildResumenReasonCodes(
        loadedPlan,
        meta.totales.lineasTotales,
        meta.totales.lineasConNovedad,
        meta.totales.unidadesSinDiferencia ?? 0
      ),
      resumenAlertas: meta.resumenAlertas,
      plan: loadedPlan,
      cambiosUbicacion: mergeKind<CambioUbicacionPar>('ubicacion'),
      crucesTalla: mergeKind<CruceTallaPar>('talla'),
      alertas: mergeKind<AlertaControlRow>('alertas'),
      comparativo: mergeKind<ComparativoManualRow>('comparativo'),
      tablaManual: meta.tablaManual,
      avisos: meta.avisos,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function subscribeActionEdits(
  conciliacionId: string,
  onEdits: (edits: Record<number, ActionEditRecord>) => void
): () => void {
  const path = `conciliaciones/${conciliacionId}/actionEdits`;
  const q = query(collection(db, path), where('visibility', '==', 'team'));
  return onSnapshot(
    q,
    (snap) => {
      const map: Record<number, ActionEditRecord> = {};
      snap.docs.forEach((d) => {
        const data = d.data();
        const actionId = Number(data.actionId);
        if (Number.isFinite(actionId)) {
          map[actionId] = {
            actionId,
            estado: (data.estado as EstadoAccion) || 'Pendiente',
            responsable: String(data.responsable ?? ''),
            observaciones: String(data.observaciones ?? ''),
            updatedByUid: String(data.updatedByUid ?? ''),
            updatedByName: String(data.updatedByName ?? ''),
          };
        }
      });
      onEdits(map);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function saveActionEditToDb(
  conciliacionId: string,
  edit: {
    actionId: number;
    estado: EstadoAccion;
    responsable: string;
    observaciones: string;
  },
  user: User
): Promise<void> {
  const editId = `action_${edit.actionId}`;
  const path = `conciliaciones/${conciliacionId}/actionEdits/${editId}`;
  try {
    await setDoc(doc(db, 'conciliaciones', conciliacionId, 'actionEdits', editId), {
      visibility: 'team',
      conciliacionId,
      actionId: edit.actionId,
      estado: edit.estado,
      responsable: edit.responsable.slice(0, 80),
      observaciones: edit.observaciones.slice(0, 400),
      updatedByUid: user.uid,
      updatedByName: safeName(user),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// PROGRAMACIÓN DE CONTEOS / TERCER CONTEO
// ---------------------------------------------------------------------------
export function subscribeConteos(
  onData: (conteos: ConteoProgramadoRecord[]) => void
): () => void {
  const path = 'conteos';
  const q = query(collection(db, path), where('visibility', '==', 'team'));
  return onSnapshot(
    q,
    (snap) => {
      const list: ConteoProgramadoRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          visibility: 'team',
          conciliacionId: String(data.conciliacionId ?? 'snapshot_mz'),
          ubicacion: String(data.ubicacion ?? ''),
          sku: String(data.sku ?? ''),
          articulo: String(data.articulo ?? ''),
          talla: String(data.talla ?? ''),
          div: String(data.div ?? ''),
          tipoConteo: data.tipoConteo ?? '3er Conteo',
          motivo: String(data.motivo ?? ''),
          prioridad: data.prioridad ?? 'Alta',
          saldoSwiftlog: Number(data.saldoSwiftlog ?? 0),
          conteo1: Number(data.conteo1 ?? 0),
          conteo2: data.conteo2 === null || data.conteo2 === undefined ? null : Number(data.conteo2),
          conteo3: data.conteo3 === null || data.conteo3 === undefined ? null : Number(data.conteo3),
          responsable: String(data.responsable ?? ''),
          fechaProgramada: String(data.fechaProgramada ?? ''),
          turno: data.turno ?? 'Mañana',
          estado: data.estado ?? 'Programado',
          notas: String(data.notas ?? ''),
          createdByUid: String(data.createdByUid ?? ''),
          createdByName: String(data.createdByName ?? ''),
          createdAtIso: tsToIso(data.createdAt),
          updatedAtIso: tsToIso(data.updatedAt),
        };
      });
      list.sort((a, b) => (b.createdAtIso ?? '').localeCompare(a.createdAtIso ?? ''));
      onData(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function createConteoInDb(
  payload: Omit<ConteoProgramadoRecord, 'id' | 'visibility' | 'createdByUid' | 'createdByName' | 'createdAtIso' | 'updatedAtIso'>,
  user: User
): Promise<string> {
  const conteoId = cleanId('cnt');
  const path = `conteos/${conteoId}`;
  try {
    await setDoc(doc(db, 'conteos', conteoId), {
      visibility: 'team',
      conciliacionId: (payload.conciliacionId || 'snapshot_mz').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
      ubicacion: payload.ubicacion.trim().slice(0, 40) || 'SIN_UBIC',
      sku: payload.sku.trim().slice(0, 40) || 'SIN_SKU',
      articulo: (payload.articulo || payload.sku.slice(0, 6)).trim().slice(0, 20),
      talla: payload.talla.trim().slice(0, 20),
      div: payload.div.trim().slice(0, 20),
      tipoConteo: payload.tipoConteo,
      motivo: payload.motivo.trim().slice(0, 60) || 'Manual',
      prioridad: payload.prioridad,
      saldoSwiftlog: Number(payload.saldoSwiftlog) || 0,
      conteo1: Number(payload.conteo1) || 0,
      conteo2: payload.conteo2 === null ? null : Number(payload.conteo2),
      conteo3: payload.conteo3 === null ? null : Number(payload.conteo3),
      responsable: payload.responsable.trim().slice(0, 80),
      fechaProgramada: payload.fechaProgramada.trim().slice(0, 20) || new Date().toISOString().slice(0, 10),
      turno: payload.turno,
      estado: payload.estado === 'Cerrado' || payload.estado === 'Contado' ? 'Programado' : payload.estado,
      notas: payload.notas.trim().slice(0, 500),
      createdByUid: user.uid,
      createdByName: safeName(user),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return conteoId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function createConteosBatchInDb(
  items: Array<Omit<ConteoProgramadoRecord, 'id' | 'visibility' | 'createdByUid' | 'createdByName' | 'createdAtIso' | 'updatedAtIso'>>,
  user: User
): Promise<void> {
  const path = 'conteos';
  try {
    const chunks = chunkArray(items, 350);
    for (const slice of chunks) {
      const batch = writeBatch(db);
      for (const payload of slice) {
        const conteoId = cleanId('cnt');
        const ref = doc(db, 'conteos', conteoId);
        batch.set(ref, {
          visibility: 'team',
          conciliacionId: (payload.conciliacionId || 'snapshot_mz').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
          ubicacion: payload.ubicacion.trim().slice(0, 40) || 'SIN_UBIC',
          sku: payload.sku.trim().slice(0, 40) || 'SIN_SKU',
          articulo: (payload.articulo || payload.sku.slice(0, 6)).trim().slice(0, 20),
          talla: payload.talla.trim().slice(0, 20),
          div: payload.div.trim().slice(0, 20),
          tipoConteo: payload.tipoConteo,
          motivo: payload.motivo.trim().slice(0, 60) || 'Manual',
          prioridad: payload.prioridad,
          saldoSwiftlog: Number(payload.saldoSwiftlog) || 0,
          conteo1: Number(payload.conteo1) || 0,
          conteo2: payload.conteo2 === null ? null : Number(payload.conteo2),
          conteo3: payload.conteo3 === null ? null : Number(payload.conteo3),
          responsable: payload.responsable.trim().slice(0, 80),
          fechaProgramada: payload.fechaProgramada.trim().slice(0, 20) || new Date().toISOString().slice(0, 10),
          turno: payload.turno,
          estado: 'Programado',
          notas: payload.notas.trim().slice(0, 500),
          createdByUid: user.uid,
          createdByName: safeName(user),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateConteoInDb(
  conteoId: string,
  patch: Partial<
    Pick<
      ConteoProgramadoRecord,
      'estado' | 'conteo3' | 'responsable' | 'fechaProgramada' | 'turno' | 'notas' | 'prioridad' | 'tipoConteo'
    >
  >
): Promise<void> {
  const path = `conteos/${conteoId}`;
  try {
    const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.estado !== undefined) cleanPatch.estado = patch.estado;
    if (patch.conteo3 !== undefined) cleanPatch.conteo3 = patch.conteo3;
    if (patch.responsable !== undefined) cleanPatch.responsable = patch.responsable.slice(0, 80);
    if (patch.fechaProgramada !== undefined) cleanPatch.fechaProgramada = patch.fechaProgramada.slice(0, 20);
    if (patch.turno !== undefined) cleanPatch.turno = patch.turno;
    if (patch.notas !== undefined) cleanPatch.notas = patch.notas.slice(0, 500);
    if (patch.prioridad !== undefined) cleanPatch.prioridad = patch.prioridad;
    if (patch.tipoConteo !== undefined) cleanPatch.tipoConteo = patch.tipoConteo;

    await updateDoc(doc(db, 'conteos', conteoId), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteConteoInDb(conteoId: string): Promise<void> {
  const path = `conteos/${conteoId}`;
  try {
    await deleteDoc(doc(db, 'conteos', conteoId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
