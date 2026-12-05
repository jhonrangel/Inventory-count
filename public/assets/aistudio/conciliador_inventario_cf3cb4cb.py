#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
CONCILIADOR DE NOVEDADES DE INVENTARIO  (Swiftlog vs. conteos físicos)
======================================================================

Qué hace
--------
Lee la hoja "Base" del Excel de inventario (Saldo Swiftlog, 1er conteo,
2do conteo) y, en lugar de cruzar a mano, hace TODO el proceso:

  0. Recalcula el conteo definitivo con la misma regla del Excel
        si 1er conteo == saldo  -> definitivo = 1er conteo
        si no                   -> definitivo = 2do conteo
     y marca los casos en que el Excel "se traga" una diferencia
     (sin 2do conteo, 2do conteo que contradice al 1ro, etc.).
  1. Clasifica cada línea con diferencia, EN ESTE ORDEN DE PRIORIDAD:
        a) Justificadas  : QI, Cierre de Q, Novedad Cíclico (columna Justificación)
        b) Cambio de ubicación : MISMO SKU, una ubicación con (-) y otra con (+)
        c) Cruce de talla      : MISMO ARTÍCULO (6 primeros caracteres del SKU),
                                 distinta talla, una línea (-) y otra (+)
        d) Faltante / Sobrante : lo que no se pudo cruzar
  2. Empareja origen<->destino (quién cruza con quién y cuántas unidades).
  3. Genera, línea por línea, QUÉ HACER en Swiftlog (mover, ajustar +/-,
     justificar, reconteo) con prioridad y validación previa.
  4. Genera el libro de resultados con: Resumen, Plan_Accion,
     Cambios_Ubicacion, Cruces_Talla, Alertas_Control, Comparativo_Manual y Reglas.

Uso
---
    python conciliador_inventario.py ARCHIVO.xlsx
    python conciliador_inventario.py ARCHIVO.xlsx --hoja Base --umbral 5 --salida Plan.xlsx

Requisitos:  pip install pandas openpyxl
"""
import argparse
import sys
from collections import defaultdict

import pandas as pd
from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.formatting.rule import CellIsRule, FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

# ----------------------------------------------------------------------------
# PARÁMETROS (se pueden cambiar por línea de comandos)
# ----------------------------------------------------------------------------
UMBRAL_VALIDACION = 5          # |unidades| >= umbral en faltante/sobrante => 3er conteo antes de ajustar
HOJA_BASE = "Base"
FILA_ENCABEZADO = 2            # en la hoja Base los títulos están en la fila 2

# Clases (nombres idénticos a la hoja "Tabla" del archivo original)
C_CU_NEG, C_CU_POS = "Cambio Ubicación Negativo", "Cambio Ubicación Positivo"
C_QI, C_CIERRE_Q, C_CICLICO = "Cambio Ubicación QI", "Cierre de Q", "Novedad Cíclico"
C_CR_NEG, C_CR_POS = "Cruce Talla Negativo", "Cruce Talla Positivo"
C_FALT, C_SOBR = "Faltante", "Sobrante"
ORDEN_CLASES = [C_CU_NEG, C_CU_POS, C_QI, C_CR_NEG, C_CR_POS, C_CIERRE_Q, C_CICLICO, C_FALT, C_SOBR]
FAMILIA = {C_CU_NEG: "CU", C_CU_POS: "CU", C_QI: "QI", C_CR_NEG: "CRUCE", C_CR_POS: "CRUCE",
           C_CIERRE_Q: "CIERRE_Q", C_CICLICO: "CICLICO", C_FALT: "FALTANTE", C_SOBR: "SOBRANTE"}


# ----------------------------------------------------------------------------
# 1. CARGA Y RECÁLCULO DEL DEFINITIVO
# ----------------------------------------------------------------------------
def cargar(ruta, hoja, fila_enc):
    df = pd.read_excel(ruta, sheet_name=hoja, header=fila_enc - 1)
    df = df[df["Sku"].notna()].copy()                       # descarta fila de totales
    df["fila_excel"] = df.index + fila_enc + 1
    for c in ("Sku", "Ubicación", "Talla", "DIV"):
        df[c] = df[c].astype(str).str.strip()
    df["Articulo"] = df["Sku"].str[:6]                      # artículo = 6 primeros caracteres
    df["saldo"] = df["Saldos Swiftlog"].fillna(0)
    df["p1"] = df["Primer Conteo"].fillna(0)
    df["p2"] = df["Segundo Conteo"]                         # NaN = no se hizo 2do conteo
    ok1 = df["p1"] == df["saldo"]
    df["def_prog"] = df["p1"].where(ok1, df["p2"].fillna(0))
    df["sin_2do"] = (~ok1) & df["p2"].isna()
    df["dif"] = df["def_prog"] - df["saldo"]
    df["just"] = ""
    t = df["Justificación"].fillna("").astype(str).str.upper()
    df.loc[t.str.contains("QI"), "just"] = "QI"
    df.loc[t.str.contains("CIERRE"), "just"] = "CIERRE_Q"
    df.loc[t.str.contains("CICLIC|CÍCLIC"), "just"] = "CICLICO"
    return df


def aisle(ubic):
    return ubic.split(".")[0]


def emparejar(neg, pos, rem, df):
    """Empareja líneas negativas con positivas. Prefiere el mismo pasillo y la mayor cantidad."""
    pares = []
    while True:
        cn = [i for i in neg if rem[i] > 0]
        cp = [i for i in pos if rem[i] > 0]
        if not cn or not cp:
            break
        n, p = max(((n, p) for n in cn for p in cp),
                   key=lambda x: (aisle(df.at[x[0], "Ubicación"]) == aisle(df.at[x[1], "Ubicación"]),
                                  min(rem[x[0]], rem[x[1]])))
        q = min(rem[n], rem[p])
        rem[n] -= q
        rem[p] -= q
        pares.append((n, p, q))
    return pares


# ----------------------------------------------------------------------------
# 2. MOTOR DE CLASIFICACIÓN
# ----------------------------------------------------------------------------
def analizar(df, umbral):
    plan, pares_cu, pares_cr, alertas = [], [], [], []
    nov = df[df["dif"] != 0]
    just = nov[(nov["just"] != "") & (nov["dif"] > 0)]
    pool = nov.drop(just.index)
    rem = {i: abs(df.at[i, "dif"]) for i in pool.index}

    def alerta_linea(i):
        a = []
        r = df.loc[i]
        if pd.notna(r["p2"]) and r["p1"] != r["saldo"] and r["p2"] not in (r["p1"], r["saldo"]):
            a.append("2do conteo distinto del 1ro y del saldo")
        if r["saldo"] == 0 and r["dif"] > 0:
            a.append("Sobrante en ubicación sin saldo")
        if r["def_prog"] == 0 and r["saldo"] > 0:
            a.append("Ubicación quedó en 0")
        return "; ".join(a)

    def add(i, clase, qty, contra, accion, tipo, ajuste, valid="", prio="Baja"):
        r = df.loc[i]
        plan.append({
            "Fila Base": int(r["fila_excel"]), "Item": r["Item"], "Ubicación": r["Ubicación"], "SKU": r["Sku"],
            "Artículo": r["Articulo"], "Talla": r["Talla"], "DIV": r["DIV"], "Saldo": r["saldo"],
            "1er Conteo": r["p1"], "2do Conteo": r["p2"], "Definitivo": r["def_prog"], "Dif. línea": r["dif"],
            "Clasificación": clase, "Qty cubierta": qty, "Contraparte": contra, "Acción a ejecutar": accion,
            "Tipo en Swiftlog": tipo, "Ajuste Swiftlog": ajuste, "Prioridad": prio,
            "Validación previa": valid, "Alertas": alerta_linea(i), "idx": i})

    # ---- a) CAMBIO DE UBICACIÓN: mismo SKU -----------------------------------------------------
    for sku, g in pool.groupby("Sku"):
        neg = [i for i in g.index if df.at[i, "dif"] < 0]
        pos = [i for i in g.index if df.at[i, "dif"] > 0]
        if not neg or not pos:
            continue
        for n, p, q in emparejar(neg, pos, rem, df):
            un, up = df.at[n, "Ubicación"], df.at[p, "Ubicación"]
            pares_cu.append({"SKU": sku, "Artículo": df.at[n, "Articulo"], "Talla": df.at[n, "Talla"],
                             "DIV": df.at[n, "DIV"], "Ubicación ORIGEN (sale)": un, "Fila Base origen": int(df.at[n, "fila_excel"]),
                             "Ubicación DESTINO (entra)": up, "Fila Base destino": int(df.at[p, "fila_excel"]),
                             "Unidades a mover": q, "Mismo pasillo": "Sí" if aisle(un) == aisle(up) else "No",
                             "Acción": f"Registrar traslado de {q:g} und de {un} a {up} en Swiftlog (sin ajuste de inventario)."})
            add(n, C_CU_NEG, -q, f"{up} (fila {int(df.at[p,'fila_excel'])})",
                f"Trasladar {q:g} und del SKU {sku} de {un} a {up}. Es un movimiento: NO ajustar inventario.",
                "Movimiento de ubicación", 0, prio="Baja")
            add(p, C_CU_POS, q, f"{un} (fila {int(df.at[n,'fila_excel'])})",
                f"Recibir {q:g} und del SKU {sku} provenientes de {un} (misma operación de traslado). NO ajustar inventario.",
                "Movimiento de ubicación", 0, prio="Baja")

    # ---- b) CRUCE DE TALLA: mismo artículo, distinto SKU ----------------------------------------
    for art, g in pool.groupby("Articulo"):
        neg = [i for i in g.index if df.at[i, "dif"] < 0 and rem[i] > 0]
        pos = [i for i in g.index if df.at[i, "dif"] > 0 and rem[i] > 0]
        if not neg or not pos:
            continue
        for n, p, q in emparejar(neg, pos, rem, df):
            sn, sp = df.loc[n], df.loc[p]
            pares_cr.append({"Artículo": art, "DIV": sn["DIV"],
                             "Talla NEGATIVA (faltó)": sn["Talla"], "SKU negativo": sn["Sku"], "Ubicación neg.": sn["Ubicación"], "Fila Base neg.": int(sn["fila_excel"]),
                             "Talla POSITIVA (sobró)": sp["Talla"], "SKU positivo": sp["Sku"], "Ubicación pos.": sp["Ubicación"], "Fila Base pos.": int(sp["fila_excel"]),
                             "Unidades cruzadas": q,
                             "Acción": f"Ajuste -{q:g} SKU {sn['Sku']} (talla {sn['Talla']}) y +{q:g} SKU {sp['Sku']} (talla {sp['Talla']}); neto 0 unidades del artículo {art}."})
            add(n, C_CR_NEG, -q, f"SKU {sp['Sku']} talla {sp['Talla']} en {sp['Ubicación']} (fila {int(sp['fila_excel'])})",
                f"Ajuste NEGATIVO de {q:g} und en {sn['Ubicación']} (talla {sn['Talla']}), compensado con ajuste POSITIVO en talla {sp['Talla']}. "
                f"Causa probable: talla mal ubicada/despachada. Neto del artículo = 0.",
                "Cruce de talla (ajuste -)", -q, prio="Media")
            add(p, C_CR_POS, q, f"SKU {sn['Sku']} talla {sn['Talla']} en {sn['Ubicación']} (fila {int(sn['fila_excel'])})",
                f"Ajuste POSITIVO de {q:g} und en {sp['Ubicación']} (talla {sp['Talla']}), compensado con el ajuste NEGATIVO de talla {sn['Talla']}. Neto del artículo = 0.",
                "Cruce de talla (ajuste +)", q, prio="Media")

    # ---- c) RESTO: FALTANTE / SOBRANTE ----------------------------------------------------------
    for i in pool.index:
        q = rem[i]
        if q <= 0:
            continue
        r = df.loc[i]
        grande = q >= umbral
        d2 = pd.notna(r["p2"]) and r["p1"] != r["saldo"] and r["p2"] not in (r["p1"], r["saldo"])
        if r["dif"] < 0:
            v = []
            if grande: v.append(f"Faltante >= {umbral}: 3er conteo/auditoría antes de ajustar")
            if r["def_prog"] == 0 and r["saldo"] > 0: v.append("Ubicación quedó en 0: confirmar que no fue trasladada ni está en QI/devoluciones")
            if d2: v.append("1er y 2do conteo no coinciden: 3er conteo")
            add(i, C_FALT, -q, "",
                f"Buscar {q:g} und del SKU {r['Sku']} (ubicaciones contiguas, QI, devoluciones, cross-dock). Si no aparecen: AJUSTE NEGATIVO de {q:g} en {r['Ubicación']}.",
                "Ajuste negativo", -q, "; ".join(v), "Alta" if (grande or d2) else "Media")
        else:
            v = []
            if grande: v.append(f"Sobrante >= {umbral}: 3er conteo/auditoría antes de ajustar")
            if r["saldo"] == 0: v.append("SKU sin saldo en la ubicación: validar recibo/devolución/ubicación mal grabada")
            if d2: v.append("1er y 2do conteo no coinciden: 3er conteo")
            add(i, C_SOBR, q, "",
                f"Validar origen de {q:g} und del SKU {r['Sku']} en {r['Ubicación']} (recibos, devoluciones, otra ubicación). Si no hay origen: AJUSTE POSITIVO de {q:g}.",
                "Ajuste positivo", q, "; ".join(v), "Alta" if (grande or d2) else "Media")

    # ---- d) JUSTIFICADAS ------------------------------------------------------------------------
    for i in just.index:
        r, q = df.loc[i], df.at[i, "dif"]
        if r["just"] == "QI":
            add(i, C_QI, q, "Ubicación QI (no contada)",
                f"Sobrante justificado por CAMBIO QI: registrar traslado de {q:g} und desde QI a {r['Ubicación']}. NO ajustar. Adjuntar soporte QI.",
                "Movimiento de ubicación", 0, prio="Baja")
        elif r["just"] == "CIERRE_Q":
            add(i, C_CIERRE_Q, q, str(r["Justificación"]),
                f"Unidades justificadas por {r['Justificación']}: NO ajustar. Validar con el documento de cierre que las {q:g} und queden ingresadas; si el cierre ya está contabilizado y no las incluye, ajuste positivo.",
                "Sin ajuste (justificado)", 0, "Requiere soporte del cierre de Q", "Media")
        else:
            add(i, C_CICLICO, q, str(r["Justificación"]),
                f"Sobrante ya justificado ({r['Justificación']}): AJUSTE POSITIVO de {q:g} und en {r['Ubicación']} con soporte del cíclico.",
                "Ajuste positivo", q, "Adjuntar soporte del cíclico", "Media")
        # ¿hay un faltante del mismo artículo sin cruzar?
        for j in pool.index:
            if df.at[j, "Articulo"] == r["Articulo"] and df.at[j, "dif"] < 0 and rem[j] > 0:
                alertas.append({"Código": "POSIBLE_CRUCE_JUSTIFICADO", "Severidad": "Media", "Ubicación": df.at[j, "Ubicación"],
                                "SKU": df.at[j, "Sku"], "DIV": df.at[j, "DIV"], "Saldo": df.at[j, "saldo"], "1er Conteo": df.at[j, "p1"],
                                "2do Conteo": df.at[j, "p2"], "Definitivo": df.at[j, "def_prog"], "Fila Base": int(df.at[j, "fila_excel"]),
                                "Detalle": f"Faltante de {rem[j]:g} und; el mismo artículo {r['Articulo']} tiene un sobrante justificado ({r['Justificación']}) de {q:g} und en {r['Ubicación']} (fila {int(r['fila_excel'])}).",
                                "Acción recomendada": "Confirmar si el sobrante realmente es del cierre/QI; si no, cruzar talla en vez de ajustar el faltante."})

    plan_df = pd.DataFrame(plan)
    plan_df["Ajuste Swiftlog"] = plan_df["Ajuste Swiftlog"].astype(float)
    plan_df["_ord"] = plan_df["Clasificación"].map({c: k for k, c in enumerate(ORDEN_CLASES)})
    plan_df["_pr"] = plan_df["Prioridad"].map({"Alta": 0, "Media": 1, "Baja": 2})
    plan_df = plan_df.sort_values(["_pr", "_ord", "Artículo", "SKU", "Ubicación"]).drop(columns=["_ord", "_pr"]).reset_index(drop=True)
    plan_df.insert(0, "ID", range(1, len(plan_df) + 1))

    # ---- ALERTAS DE CONTROL (problemas del proceso de conteo) ------------------------------------
    def base_alert(i, cod, sev, det, acc):
        r = df.loc[i]
        return {"Código": cod, "Severidad": sev, "Ubicación": r["Ubicación"], "SKU": r["Sku"], "DIV": r["DIV"], "Saldo": r["saldo"],
                "1er Conteo": r["p1"], "2do Conteo": r["p2"], "Definitivo": r["def_prog"], "Fila Base": int(r["fila_excel"]),
                "Detalle": det, "Acción recomendada": acc}

    for i in df[df["sin_2do"]].index:
        r = df.loc[i]
        sev = "Crítica" if r["p1"] >= 100 else "Alta"
        alertas.append(base_alert(i, "SIN_2DO_CONTEO", sev,
                       f"1er conteo ({r['p1']:g}) distinto del saldo ({r['saldo']:g}) y NO hay 2do conteo: el Excel asume definitivo = 0 y la línea queda como 'Sin Diferencia'.",
                       "Hacer 2do conteo en la ubicación antes de cerrar. Si el 1er conteo es real, hay un sobrante oculto de " + f"{r['p1'] - r['saldo']:g} und."))
    ign = df[(df["p1"] == df["saldo"]) & df["p2"].notna() & (df["p2"] != df["p1"])]
    for i in ign.index:
        r = df.loc[i]
        alertas.append(base_alert(i, "2DO_CONTEO_IGNORADO", "Alta",
                       f"El 1er conteo coincide con el saldo ({r['p1']:g}) pero el 2do conteo dice {r['p2']:g}; el Excel ignora el 2do conteo.",
                       "Aclarar cuál conteo es el correcto (3er conteo)."))
    for i in df[df["p2"].notna() & (df["p1"] != df["saldo"]) & ~df["p2"].isin([])].index:
        r = df.loc[i]
        if r["p2"] not in (r["p1"], r["saldo"]):
            alertas.append(base_alert(i, "3ER_CONTEO_RECOMENDADO", "Alta",
                           f"Saldo {r['saldo']:g}, 1er conteo {r['p1']:g}, 2do conteo {r['p2']:g}: los tres valores son distintos.",
                           "3er conteo con supervisor antes de ejecutar el ajuste."))
    dup = df[df.duplicated(["Ubicación", "Sku"], keep=False)]
    for (u, s), g in dup.groupby(["Ubicación", "Sku"]):
        i = g.index[0]
        alertas.append(base_alert(i, "LINEA_DUPLICADA", "Media",
                       f"La combinación ubicación+SKU aparece {len(g)} veces (filas {', '.join(str(int(x)) for x in g['fila_excel'])}) con 1er conteo {', '.join(f'{x:g}' for x in g['p1'])}.",
                       "Consolidar en una sola línea y confirmar el conteo real."))
    for _, r in plan_df[(plan_df["Clasificación"].isin([C_FALT, C_SOBR])) & (plan_df["Qty cubierta"].abs() >= umbral)].iterrows():
        alertas.append({"Código": "DIFERENCIA_GRANDE", "Severidad": "Alta", "Ubicación": r["Ubicación"], "SKU": r["SKU"], "DIV": r["DIV"],
                        "Saldo": r["Saldo"], "1er Conteo": r["1er Conteo"], "2do Conteo": r["2do Conteo"], "Definitivo": r["Definitivo"],
                        "Fila Base": r["Fila Base"], "Detalle": f"{r['Clasificación']} de {abs(r['Qty cubierta']):g} und (umbral {umbral}).",
                        "Acción recomendada": "3er conteo/auditoría antes del ajuste; revisar movimientos recientes del SKU."})
    al_df = pd.DataFrame(alertas)
    sev_ord = {"Crítica": 0, "Alta": 1, "Media": 2}
    al_df["_s"] = al_df["Severidad"].map(sev_ord)
    al_df = al_df.sort_values(["_s", "Código", "Fila Base"]).drop(columns="_s").reset_index(drop=True)
    return plan_df, pd.DataFrame(pares_cu), pd.DataFrame(pares_cr), al_df


# ----------------------------------------------------------------------------
# 3. COMPARATIVO CONTRA LA CLASIFICACIÓN MANUAL
# ----------------------------------------------------------------------------
def familia_manual(r):
    rc = str(r["Reason Code"]).strip()
    j = str(r["just"])
    if rc == "Cambio Ubicación": return {"CU"}
    if rc == "Cambio Ubicación QI": return {"QI"}
    if rc in ("Cruce de Tallas Neg", "Cruce de Tallas Pos"): return {"CRUCE"}
    if rc == "Cruce de talla Neg / Faltante": return {"CRUCE", "FALTANTE"}
    if rc == "Cruce de talla Pos / Sobrante": return {"CRUCE", "SOBRANTE"}
    if rc == "Cruce de talla Pos / Cierre de Q": return {"CRUCE", "CIERRE_Q"}
    if rc == "Faltante": return {"FALTANTE"}
    if rc == "Sobrante": return {j} if j in ("CIERRE_Q", "CICLICO") else {"SOBRANTE"}
    return {rc}


def comparativo(df, plan_df):
    fam_prog = plan_df.groupby("Fila Base")["Clasificación"].apply(lambda s: {FAMILIA[c] for c in s})
    filas = []
    for i in df[df["dif"] != 0].index:
        r = df.loc[i]
        fm, fp = familia_manual(r), fam_prog.get(int(r["fila_excel"]), set())
        if fm != fp:
            filas.append({"Fila Base": int(r["fila_excel"]), "Ubicación": r["Ubicación"], "SKU": r["Sku"], "Talla": r["Talla"],
                          "Dif. línea": r["dif"], "Reason Code MANUAL": r["Reason Code"], "Clasificación PROGRAMA": " + ".join(sorted(fp)),
                          "Observación": ""})
    out = pd.DataFrame(filas)
    if not out.empty:
        art_just = set(df[(df["just"] != "") & (df["dif"] > 0)]["Articulo"])
        art_de = df.set_index("fila_excel")["Articulo"]
        for k, row in out.iterrows():
            man, prog = row["Reason Code MANUAL"].upper(), row["Clasificación PROGRAMA"]
            if "CRUCE" in man and prog == "CU":
                obs = "Mismo SKU (misma talla) en 2 ubicaciones: es CAMBIO DE UBICACIÓN, no cruce de talla. El manual generó ajuste -1/+1 que no corresponde."
            elif art_de.get(row["Fila Base"]) in art_just:
                obs = "Hay un sobrante justificado (Cierre de Q/QI) en el mismo artículo: no se usa para cruzar tallas; el faltante queda para revisión (alerta POSIBLE_CRUCE_JUSTIFICADO)."
            else:
                obs = "Mismo artículo con más negativos que positivos (o viceversa): el programa cruza con la ubicación más cercana (mismo pasillo). Las unidades netas son iguales."
            out.at[k, "Observación"] = obs
    return out


# ----------------------------------------------------------------------------
# 4. LIBRO DE RESULTADOS
# ----------------------------------------------------------------------------
FONT = "Arial"
F_BASE, F_BOLD = Font(name=FONT, size=10), Font(name=FONT, size=10, bold=True)
F_HDR = Font(name=FONT, size=10, bold=True, color="FFFFFF")
F_INPUT = Font(name=FONT, size=10, color="0000FF")
FILL_HDR = PatternFill("solid", fgColor="1F3864")
FILL_SEC = PatternFill("solid", fgColor="D9E1F2")
THIN = Side(style="thin", color="BFBFBF")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)


def escribir_tabla(ws, df, fila0=1, anchos=None, filtro=True, wrap_cols=()):
    cols = list(df.columns)
    for j, c in enumerate(cols, 1):
        cell = ws.cell(fila0, j, c)
        cell.font, cell.fill, cell.border = F_HDR, FILL_HDR, BORDER
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    for i, row in enumerate(df.itertuples(index=False), fila0 + 1):
        for j, v in enumerate(row, 1):
            if pd.isna(v) if not isinstance(v, str) else False:
                v = None
            elif hasattr(v, "item"):
                v = v.item()
            cell = ws.cell(i, j, v)
            cell.font, cell.border = F_BASE, BORDER
            if cols[j - 1] in wrap_cols:
                cell.alignment = Alignment(wrap_text=True, vertical="top")
            if isinstance(v, float) and v == int(v):
                cell.number_format = "#,##0;-#,##0;0"
    for j, c in enumerate(cols, 1):
        ws.column_dimensions[get_column_letter(j)].width = (anchos or {}).get(c, max(10, min(len(str(c)) + 3, 22)))
    ws.freeze_panes = ws.cell(fila0 + 1, 1)
    if filtro and len(df):
        ws.auto_filter.ref = f"A{fila0}:{get_column_letter(len(cols))}{fila0 + len(df)}"
    ws.row_dimensions[fila0].height = 32


def construir_libro(salida, df, plan_df, cu_df, cr_df, al_df, comp_df, tabla_manual, umbral, ajuste_manual=0):
    wb = Workbook()

    # ---------------- Plan_Accion ----------------
    wp = wb.active
    wp.title = "Plan_Accion"
    plan_x = plan_df.drop(columns=["idx"]).copy()
    plan_x["Estado"] = "Pendiente"
    plan_x["Responsable"] = None
    plan_x["Observaciones"] = None
    anchos = {"ID": 6, "Fila Base": 9, "Item": 8, "Ubicación": 11, "SKU": 12, "Artículo": 9, "Talla": 7, "DIV": 9, "Saldo": 8,
              "1er Conteo": 9, "2do Conteo": 9, "Definitivo": 10, "Dif. línea": 9, "Clasificación": 25, "Qty cubierta": 10,
              "Contraparte": 38, "Acción a ejecutar": 80, "Tipo en Swiftlog": 24, "Ajuste Swiftlog": 11, "Prioridad": 10,
              "Validación previa": 45, "Alertas": 34, "Estado": 12, "Responsable": 14, "Observaciones": 28}
    escribir_tabla(wp, plan_x, anchos=anchos, wrap_cols=("Acción a ejecutar", "Validación previa", "Alertas", "Contraparte"))
    n_plan = len(plan_x)
    last = n_plan + 1
    dv = DataValidation(type="list", formula1='"Pendiente,En proceso,Ejecutado,Rechazado"', allow_blank=True)
    wp.add_data_validation(dv)
    col_estado = list(plan_x.columns).index("Estado") + 1
    dv.add(f"{get_column_letter(col_estado)}2:{get_column_letter(col_estado)}{last}")
    col_pr = get_column_letter(list(plan_x.columns).index("Prioridad") + 1)
    rng = f"{col_pr}2:{col_pr}{last}"
    wp.conditional_formatting.add(rng, CellIsRule(operator="equal", formula=['"Alta"'], fill=PatternFill("solid", bgColor="F8CBAD")))
    wp.conditional_formatting.add(rng, CellIsRule(operator="equal", formula=['"Media"'], fill=PatternFill("solid", bgColor="FFE699")))
    wp.conditional_formatting.add(rng, CellIsRule(operator="equal", formula=['"Baja"'], fill=PatternFill("solid", bgColor="C6E0B4")))
    wp.sheet_view.zoomScale = 90

    # ---------------- Cambios_Ubicacion / Cruces_Talla ----------------
    wc = wb.create_sheet("Cambios_Ubicacion")
    escribir_tabla(wc, cu_df, anchos={"SKU": 12, "Acción": 80, "Unidades a mover": 11, "Ubicación ORIGEN (sale)": 16, "Ubicación DESTINO (entra)": 16}, wrap_cols=("Acción",))
    wt = wb.create_sheet("Cruces_Talla")
    escribir_tabla(wt, cr_df, anchos={"Acción": 90, "SKU negativo": 12, "SKU positivo": 12, "Unidades cruzadas": 11}, wrap_cols=("Acción",))

    # ---------------- Alertas_Control ----------------
    wa = wb.create_sheet("Alertas_Control")
    escribir_tabla(wa, al_df, anchos={"Código": 27, "Severidad": 10, "Ubicación": 11, "SKU": 12, "Detalle": 80, "Acción recomendada": 60, "Fila Base": 9},
                   wrap_cols=("Detalle", "Acción recomendada"))
    n_al = len(al_df)

    # ---------------- Comparativo_Manual ----------------
    wm = wb.create_sheet("Comparativo_Manual")
    if comp_df.empty:
        wm["A1"] = "Sin diferencias de clasificación contra el trabajo manual."
    else:
        escribir_tabla(wm, comp_df, anchos={"Reason Code MANUAL": 32, "Clasificación PROGRAMA": 28, "Observación": 80, "SKU": 12}, wrap_cols=("Observación",))

    # ---------------- Resumen ----------------
    ws = wb.create_sheet("Resumen", 0)
    ws.sheet_view.showGridLines = False
    ws["A1"] = "CONCILIACIÓN DE NOVEDADES DE INVENTARIO – ZONA MZ"
    ws["A1"].font = Font(name=FONT, size=14, bold=True, color="1F3864")
    ws["A2"] = "Valores en azul = datos tomados del archivo original (hojas Base y Tabla). Negro = fórmulas sobre la hoja Plan_Accion."
    ws["A2"].font = Font(name=FONT, size=9, italic=True)

    def sec(r, t):
        ws.cell(r, 1, t).font = F_BOLD
        for c in range(1, 9):
            ws.cell(r, c).fill = FILL_SEC

    # 1. Datos de la base
    sec(4, "1. Datos de la base")
    datos = [("Líneas totales (ubicación+SKU)", len(df), "Filas de la hoja Base con SKU."),
             ("Saldo Swiftlog (und)", float(df["saldo"].sum()), "Suma de 'Saldos Swiftlog'."),
             ("Definitivo físico (und)", float(df["def_prog"].sum()), "Recalculado con la regla del Excel (1er conteo si coincide con el saldo; si no, 2do conteo)."),
             ("Diferencia neta (und)", "=B7-B6", None)]
    for k, (lab, val, com) in enumerate(datos, 5):
        ws.cell(k, 1, lab).font = F_BASE
        c = ws.cell(k, 2, val)
        c.font = F_BASE if isinstance(val, str) else F_INPUT
        c.number_format = "#,##0;-#,##0;0"
        if com: c.comment = Comment(com, "Programa")
    ws.cell(9, 1, "Líneas con novedad").font = F_BASE
    ws.cell(9, 2, int((df["dif"] != 0).sum())).font = F_INPUT
    ws.cell(10, 1, "% de líneas con novedad").font = F_BASE
    ws.cell(10, 2, "=IF(B5=0,0,B9/B5)").number_format = "0.00%"
    ws.cell(10, 2).font = F_BASE

    # 2. Novedades por clasificación
    sec(12, "2. Qué hacer: novedades por clasificación")
    hdr = ["Clasificación", "Líneas", "Unid. (+)", "Unid. (−)", "Neto", "Ajuste Swiftlog (und)", "Manual (hoja Tabla)", "Dif. vs manual"]
    for j, h in enumerate(hdr, 1):
        c = ws.cell(13, j, h)
        c.font, c.fill, c.border = F_HDR, FILL_HDR, BORDER
        c.alignment = Alignment(horizontal="center", wrap_text=True)
    pa = "Plan_Accion"
    cc, cq, cj = "N", "O", "S"   # Clasificación, Qty cubierta, Ajuste Swiftlog (posición en plan_x con ID al inicio)
    cols = list(plan_x.columns)
    cc = get_column_letter(cols.index("Clasificación") + 1)
    cq = get_column_letter(cols.index("Qty cubierta") + 1)
    cj = get_column_letter(cols.index("Ajuste Swiftlog") + 1)
    for k, cl in enumerate(ORDEN_CLASES, 14):
        ws.cell(k, 1, cl)
        ws.cell(k, 2, f'=COUNTIFS({pa}!${cc}$2:${cc}${last},A{k})')
        ws.cell(k, 3, f'=SUMIFS({pa}!${cq}$2:${cq}${last},{pa}!${cc}$2:${cc}${last},A{k},{pa}!${cq}$2:${cq}${last},">0")')
        ws.cell(k, 4, f'=SUMIFS({pa}!${cq}$2:${cq}${last},{pa}!${cc}$2:${cc}${last},A{k},{pa}!${cq}$2:${cq}${last},"<0")')
        ws.cell(k, 5, f"=C{k}+D{k}")
        ws.cell(k, 6, f'=SUMIFS({pa}!${cj}$2:${cj}${last},{pa}!${cc}$2:${cc}${last},A{k})')
        mv = tabla_manual.get(cl)
        if mv is None:
            ws.cell(k, 7, "n/d").font = F_BASE
            ws.cell(k, 8, "n/d").font = F_BASE
        else:
            ws.cell(k, 7, mv).font = F_INPUT
            ws.cell(k, 8, f"=ABS(E{k})-G{k}")
        for c in range(1, 9):
            cell = ws.cell(k, c)
            cell.border = BORDER
            if cell.font != F_INPUT:
                cell.font = F_BASE
            if c > 1: cell.number_format = "#,##0;-#,##0;0"
    kt = 14 + len(ORDEN_CLASES)
    ws.cell(kt, 1, "TOTAL")
    for c, L in zip(range(2, 7), "BCDEF"):
        ws.cell(kt, c, f"=SUM({L}14:{L}{kt - 1})")
    for c in range(1, 9):
        ws.cell(kt, c).font, ws.cell(kt, c).border = F_BOLD, BORDER
        if c > 1: ws.cell(kt, c).number_format = "#,##0;-#,##0;0"
    ws.cell(kt + 1, 1, "Dif. vs manual = unidades del programa − unidades de la hoja 'Tabla' (positivo: el programa clasificó más). Ver hoja Comparativo_Manual.").font = Font(name=FONT, size=9, italic=True)

    # 3. Cuadre
    r0 = kt + 3
    sec(r0, "3. Cuadre de control")
    ws.cell(r0 + 1, 1, "Neto de Plan_Accion (und)").font = F_BASE
    ws.cell(r0 + 1, 2, f"=E{kt}").number_format = "#,##0;-#,##0;0"
    ws.cell(r0 + 2, 1, "Diferencia neta de la base (und)").font = F_BASE
    ws.cell(r0 + 2, 2, "=B8").number_format = "#,##0;-#,##0;0"
    ws.cell(r0 + 3, 1, "¿Cuadra?").font = F_BOLD
    ws.cell(r0 + 3, 2, f'=IF(B{r0 + 1}=B{r0 + 2},"OK – todas las unidades están clasificadas","REVISAR")').font = F_BOLD
    ws.cell(r0 + 4, 1, "Cruces de talla: positivos = negativos").font = F_BASE
    ws.cell(r0 + 4, 2, f'=IF(E{14 + ORDEN_CLASES.index(C_CR_NEG)}+E{14 + ORDEN_CLASES.index(C_CR_POS)}=0,"OK","REVISAR")').font = F_BASE
    ws.cell(r0 + 5, 1, "Traslados: salidas = entradas").font = F_BASE
    ws.cell(r0 + 5, 2, f'=IF(E{14 + ORDEN_CLASES.index(C_CU_NEG)}+E{14 + ORDEN_CLASES.index(C_CU_POS)}=0,"OK","REVISAR")').font = F_BASE
    for r in range(r0 + 1, r0 + 3):
        ws.cell(r, 2).font = F_BASE
    i_ = {c: 14 + k for k, c in enumerate(ORDEN_CLASES)}
    ws.cell(r0 + 6, 1, "Neto de la hoja 'Tabla' manual (und)").font = F_BASE
    ws.cell(r0 + 6, 2, f"=-G{i_[C_CU_NEG]}+G{i_[C_CU_POS]}+G{i_[C_QI]}-G{i_[C_CR_NEG]}+G{i_[C_CR_POS]}+G{i_[C_CIERRE_Q]}-G{i_[C_FALT]}+G{i_[C_SOBR]}").number_format = "#,##0;-#,##0;0"
    ws.cell(r0 + 6, 2).comment = Comment("Faltante y negativos restan; sobrante, positivos, QI y Cierre de Q suman.", "Programa")
    ws.cell(r0 + 7, 1, "Tabla manual vs diferencia neta real (und)").font = F_BASE
    ws.cell(r0 + 7, 2, f"=B{r0 + 6}-B8").number_format = "#,##0;-#,##0;0"
    ws.cell(r0 + 7, 3, "La Tabla manual no cuadra con la base: faltan las unidades de 'Novedad Ciclico 19 Dic'.").font = Font(name=FONT, size=9, italic=True)
    ws.cell(r0 + 8, 1, "Ajuste neto Swiftlog – programa (und)").font = F_BASE
    ws.cell(r0 + 8, 2, f"=F{kt}").number_format = "#,##0;-#,##0;0"
    ws.cell(r0 + 9, 1, "Ajuste neto – columna Qty Ajustar manual (und)").font = F_BASE
    ws.cell(r0 + 9, 2, ajuste_manual).font = F_INPUT
    ws.cell(r0 + 9, 2).number_format = "#,##0;-#,##0;0"
    ws.cell(r0 + 9, 2).comment = Comment("Suma de la columna 'Qty Ajustar' de la hoja Base.", "Programa")
    ws.cell(r0 + 10, 1, "Diferencia de ajuste programa − manual (und)").font = F_BASE
    ws.cell(r0 + 10, 2, f"=B{r0 + 8}-B{r0 + 9}").number_format = "#,##0;-#,##0;0"
    ws.cell(r0 + 10, 3, "El manual no ajusta el remanente sobrante de los cruces Pos/Sobrante (+11) ni el Cíclico (+4), y ajusta ±1 un traslado (IG0601600).").font = Font(name=FONT, size=9, italic=True)

    # 4. Alertas
    r1 = r0 + 12
    sec(r1, "4. Alertas de control (ver hoja Alertas_Control)")
    codigos = [("SIN_2DO_CONTEO", "1er conteo ≠ saldo y sin 2do conteo: el Excel lo da como 'Sin Diferencia'"),
               ("3ER_CONTEO_RECOMENDADO", "Saldo, 1er y 2do conteo todos distintos"),
               ("2DO_CONTEO_IGNORADO", "1er conteo = saldo pero el 2do conteo difiere"),
               ("DIFERENCIA_GRANDE", f"Faltante/sobrante >= {umbral} und"),
               ("LINEA_DUPLICADA", "Misma ubicación + SKU repetida"),
               ("POSIBLE_CRUCE_JUSTIFICADO", "Faltante con sobrante justificado en el mismo artículo")]
    for j, h in enumerate(["Código", "Casos", "Unidades en juego", "Qué significa"], 1):
        c = ws.cell(r1 + 1, j, h)
        c.font, c.fill, c.border = F_HDR, FILL_HDR, BORDER
    last_al = n_al + 1
    for k, (cod, desc) in enumerate(codigos, r1 + 2):
        ws.cell(k, 1, cod)
        ws.cell(k, 2, f'=COUNTIF(Alertas_Control!$A$2:$A${max(last_al, 2)},A{k})')
        if cod == "SIN_2DO_CONTEO":
            ws.cell(k, 3, f'=SUMIFS(Alertas_Control!$G$2:$G${max(last_al, 2)},Alertas_Control!$A$2:$A${max(last_al, 2)},A{k})')
            ws.cell(k, 3).comment = Comment("Suma del 1er conteo de las líneas afectadas (unidades que el Excel descarta).", "Programa")
        else:
            ws.cell(k, 3, "")
        ws.cell(k, 4, desc)
        for c in range(1, 5):
            ws.cell(k, c).font, ws.cell(k, c).border = F_BASE, BORDER
        ws.cell(k, 3).number_format = "#,##0"
    ws.column_dimensions["A"].width = 38
    for L in "BCDEFGH":
        ws.column_dimensions[L].width = 17
    ws.column_dimensions["D"].width = 17

    # ---------------- Reglas ----------------
    wr = wb.create_sheet("Reglas")
    wr.sheet_view.showGridLines = False
    wr.column_dimensions["A"].width = 6
    wr.column_dimensions["B"].width = 120
    filas = [
        ("H", "HOJA DE RUTA: en qué orden ejecutar"),
        ("1", "BLOQUEANTES: resolver las alertas SIN_2DO_CONTEO, 3ER_CONTEO_RECOMENDADO y 2DO_CONTEO_IGNORADO (hoja Alertas_Control) ANTES de ajustar. Cambian el definitivo."),
        ("2", "Re-ejecutar el programa con los reconteos ya digitados en la Base (el programa recalcula todo)."),
        ("3", "Cambios de ubicación (hoja Cambios_Ubicacion): ejecutar traslados en Swiftlog. No generan ajuste de inventario."),
        ("4", "Justificadas: QI (traslado desde QI), Cierre de Q (validar con soporte del cierre) y Cíclico (ajuste + con soporte)."),
        ("5", "Cruces de talla (hoja Cruces_Talla): ajuste − y + por artículo, neto 0, con la misma referencia/soporte."),
        ("6", "Faltantes y Sobrantes: primero buscar/validar (columna 'Validación previa'); luego ajuste con aprobación según prioridad."),
        ("7", "Cuadre final: hoja Resumen debe decir 'OK'. Marcar Estado = Ejecutado en Plan_Accion."),
        ("", ""),
        ("H", "REGLAS DE CLASIFICACIÓN (orden de prioridad)"),
        ("A", "Definitivo = 1er conteo si coincide con el saldo Swiftlog; si no, 2do conteo. (Misma regla del Excel.) Diferencia = Definitivo − Saldo."),
        ("B", "Justificadas: si la columna Justificación contiene 'QI', 'CIERRE' o 'CICLICO' y la diferencia es positiva, la línea se clasifica así y NO participa en cruces."),
        ("C", "Cambio de ubicación: mismo SKU, una ubicación con diferencia negativa y otra con positiva. Se empareja priorizando el mismo pasillo (prefijo antes del primer punto)."),
        ("D", "Cruce de talla: mismo ARTÍCULO (6 primeros caracteres del SKU), distinto SKU (talla), negativo con positivo. Se cruza la cantidad mínima; el resto sigue como faltante/sobrante."),
        ("E", f"Faltante/Sobrante: remanente no cruzado. Si la cantidad es >= {umbral} und, o hay conflicto entre conteos, prioridad Alta y 3er conteo antes de ajustar."),
        ("", ""),
        ("H", "SUPUESTOS Y LIMITACIONES"),
        ("•", f"Umbral de validación = {umbral} und (parámetro --umbral al ejecutar el programa). No hay costos en la base, por lo que el umbral es en unidades."),
        ("•", "La hoja Base no trae 'Unidad Justificada' diligenciada: se asume que toda la diferencia positiva de una línea justificada está cubierta por la justificación."),
        ("•", "Cierre de Q: el programa NO ordena ajuste (igual que el trabajo manual, que dejó Qty Ajustar vacío). Confirmar con el cierre que las unidades ya entran al sistema."),
        ("•", "Los traslados se emparejan por SKU sin validar si la ubicación origen es vecina de la destino; la columna 'Mismo pasillo' ayuda a priorizar."),
        ("•", "Las tallas se limpian de espacios; el artículo es LEFT(SKU,6) igual que la columna Articulo de la Base."),
    ]
    for k, (a, b) in enumerate(filas, 1):
        wr.cell(k, 1, a).font = F_BOLD
        c = wr.cell(k, 2, b)
        c.font = F_BOLD if a == "H" else F_BASE
        c.alignment = Alignment(wrap_text=True, vertical="top")
        if a == "H":
            wr.cell(k, 1).value = None
            wr.cell(k, 1).fill = FILL_SEC
            c.fill = FILL_SEC

    wb.save(salida)


def leer_tabla_manual(ruta):
    try:
        t = pd.read_excel(ruta, sheet_name="Tabla", header=None)
        out = {}
        for _, r in t.iterrows():
            nom = str(r[1]).strip()
            if nom in ORDEN_CLASES and pd.notna(r[2]):
                out[nom] = float(r[2])
        return out
    except Exception:
        return {}


# ----------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description="Conciliador de novedades de inventario")
    ap.add_argument("archivo")
    ap.add_argument("--hoja", default=HOJA_BASE)
    ap.add_argument("--fila-encabezado", type=int, default=FILA_ENCABEZADO)
    ap.add_argument("--umbral", type=float, default=UMBRAL_VALIDACION)
    ap.add_argument("--salida", default="Plan_de_Accion_Inventario.xlsx")
    a = ap.parse_args()

    df = cargar(a.archivo, a.hoja, a.fila_encabezado)
    # control: el definitivo recalculado debe coincidir con el del Excel
    if "Diferencia Definitiva" in df:
        dif_excel = df["Diferencia Definitiva"].fillna(0)
        n_dif = int((dif_excel != df["dif"]).sum())
        if n_dif:
            print(f"AVISO: {n_dif} líneas con 'Diferencia Definitiva' distinta de la recalculada.", file=sys.stderr)
    plan_df, cu_df, cr_df, al_df = analizar(df, a.umbral)
    comp_df = comparativo(df, plan_df)
    ajuste_manual = float(df["Qty Ajustar"].sum()) if "Qty Ajustar" in df else 0
    construir_libro(a.salida, df, plan_df, cu_df, cr_df, al_df, comp_df, leer_tabla_manual(a.archivo), a.umbral, ajuste_manual)
    print(f"Líneas: {len(df):,} | con novedad: {(df['dif'] != 0).sum():,} | filas de plan: {len(plan_df):,} "
          f"| alertas: {len(al_df):,} | salida: {a.salida}")


if __name__ == "__main__":
    main()
