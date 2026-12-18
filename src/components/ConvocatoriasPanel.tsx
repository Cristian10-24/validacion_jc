"use client";

import { useEffect, useMemo, useState } from "react";
import type { SessionUser } from "@/lib/auth";
import { ALERTA_TXT, type TipoAlerta } from "@/lib/convocatorias/alertas";
import { DIAS, FORMULARIO_TXT, FORMULARIOS, type Formulario } from "@/lib/convocatorias/campos";
import { ESTADO_TXT, TIPO_TXT, type EstadoCruce } from "@/lib/convocatorias/cruce";
import { filtrar, type Conteo, type FilaConvocatoria, type Filtros, type TablaDisponibilidad, type Ubicacion } from "@/lib/convocatorias/resumen";
import type { PanelConvocatorias } from "@/lib/convocatorias/vista";
import AppShell from "./AppShell";
import m from "./MonitorPanel.module.css";
import s from "./ConvocatoriasPanel.module.css";

const REFRESCO_MS = 30_000;
const PAGINA = 60;
type Vista = "resumen" | "respuestas" | "alertas";

const COLOR_ESTADO: Record<EstadoCruce, string> = { estudiante_2026: "#3DD598", posible: "#FFC93C", no_2026: "#B8B2C4" };
const CLASE_ESTADO: Record<EstadoCruce, string> = { estudiante_2026: s.b2026, posible: s.bPosible, no_2026: s.bNo };
// Colores de respuesta para barras apiladas (de mejor a peor). Mismos tokens del resto del panel.
const ESCALA = ["var(--green)", "#7cc9a6", "var(--yellow)", "var(--orange)", "var(--red)", "#b8b2c4"];
const ALERTAS: TipoAlerta[] = ["nacimiento_imposible", "contradice_18", "correo", "celular", "duplicada"];
const FALTA_TXT: Record<string, string> = {
  marcaTemporal: "Marca temporal", nombre: "Nombre", documento: "Documento", correo: "Correo", celular: "Celular", ciudad: "Ciudad",
  nacimiento: "Fecha de nacimiento", mayor18: "18 años o más", horas: "Horas semanales", martes: "Disponibilidad del martes",
  compromiso: "Compromiso con toda la cohorte", yaFueMonitor: "¿Ya fue monitor?", autoriza: "Autorización de datos", quiereEmbajador: "¿Quiere ser embajador?",
};

const pct = (n: number, t: number) => (t ? Math.round((n / t) * 100) : 0);
const fechaCorta = (marca: string) => marca.replace(/:\d{2}$/, "");

function Barras({ datos, total, color = "var(--orange)" }: { datos: Conteo[]; total: number; color?: string }) {
  return (
    <div className={s.bars}>
      {datos.map((d) => (
        <div key={d.etiqueta} className={s.bar}>
          <span className={s.barLabel} title={d.etiqueta}>{d.etiqueta}</span>
          <span className={s.barVal}>{d.n}<small>{pct(d.n, total)}%</small></span>
          <span className={s.barTrack} aria-hidden><i style={{ width: `${pct(d.n, total)}%`, background: d.etiqueta === "Sin respuesta" ? "#d8d2cc" : color }} /></span>
        </div>
      ))}
      {!datos.length && <span className={s.chartSub}>Sin respuestas todavía.</span>}
    </div>
  );
}

/** Barras apiladas por ítem (recursos, herramientas) con una leyenda común. */
function Apiladas({ filas, total }: { filas: { nombre: string; valores: Conteo[] }[]; total: number }) {
  const etiquetas = [...new Set(filas.flatMap((f) => f.valores.map((v) => v.etiqueta)))];
  const color = (e: string) => (e === "Sin respuesta" ? "#d8d2cc" : ESCALA[Math.min(etiquetas.filter((x) => x !== "Sin respuesta").indexOf(e), ESCALA.length - 1)]!);
  return (
    <>
      <div className={s.stack}>
        {filas.map((f) => (
          <div key={f.nombre} className={s.stackRow}>
            <span>{f.nombre}</span>
            <span className={s.stackBar} role="img" aria-label={`${f.nombre}: ${f.valores.map((v) => `${v.etiqueta} ${v.n}`).join(", ")}`}>
              {f.valores.map((v) => <i key={v.etiqueta} title={`${v.etiqueta}: ${v.n}`} style={{ width: `${total ? (v.n / total) * 100 : 0}%`, background: color(v.etiqueta) }} />)}
            </span>
          </div>
        ))}
      </div>
      <div className={s.stackLegend}>{etiquetas.map((e) => <span key={e}><i className={s.dot} style={{ background: color(e) }} />{e}</span>)}</div>
    </>
  );
}

function Disponibilidad({ t, total }: { t: TablaDisponibilidad; total: number }) {
  const max = Math.max(1, ...t.franjas.flatMap((f) => DIAS.map((d) => t.celdas[f]?.[d] ?? 0)));
  return (
    <div className={s.ubScroll}>
      <table className={s.dispo}>
        <thead><tr><th>Franja</th>{DIAS.map((d) => <th key={d}>{d.slice(0, 3)}</th>)}</tr></thead>
        <tbody>
          {t.franjas.map((f) => (
            <tr key={f}>
              <td>{f}</td>
              {DIAS.map((d) => {
                const n = t.celdas[f]?.[d] ?? 0;
                return <td key={d} style={{ background: n ? `rgba(242, 92, 42, ${0.12 + (n / max) * 0.7})` : "#f7f4f1", color: n / max > 0.55 ? "#fff" : "var(--ink)" }}>{n || "·"}</td>;
              })}
            </tr>
          ))}
          {!t.franjas.length && <tr><td colSpan={DIAS.length + 1}>Sin respuestas todavía.</td></tr>}
        </tbody>
        <tfoot><tr><td>Con alguna franja</td>{DIAS.map((d) => <td key={d} title={`${pct(t.porDia[d] ?? 0, total)}% de ${total}`}>{t.porDia[d] ?? 0}</td>)}</tr></tfoot>
      </table>
    </div>
  );
}

export default function ConvocatoriasPanel({ user, puedeRevisar }: { user: SessionUser; puedeRevisar: boolean }) {
  const [data, setData] = useState<PanelConvocatorias | null>(null);
  const [error, setError] = useState(false);
  const [vista, setVista] = useState<Vista>("resumen");
  const [f, setF] = useState<Filtros>({});
  const [limite, setLimite] = useState(PAGINA);
  const [detalle, setDetalle] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [alertaSel, setAlertaSel] = useState<TipoAlerta | "">("");

  async function cargar(silencioso = false) {
    try {
      const res = await fetch("/api/convocatorias", { cache: "no-store" });
      if (res.status === 401) return window.location.assign("/login");
      if (!res.ok) throw new Error();
      setData(await res.json());
      setError(false);
    } catch {
      if (!silencioso) setError(true);
    }
  }

  // Carga + refresco cada 30 s (pestaña visible) y al volver a la pestaña. Filtros y posición se mantienen.
  useEffect(() => {
    cargar();
    const tick = setInterval(() => { if (document.visibilityState === "visible") cargar(true); }, REFRESCO_MS);
    const onVisible = () => { if (document.visibilityState === "visible") cargar(true); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(tick); document.removeEventListener("visibilitychange", onVisible); };
  }, []);

  const filas = useMemo(() => data?.filas ?? [], [data]);
  const visibles = useMemo(() => filtrar(filas, f), [filas, f]);
  const paises = useMemo(() => [...new Set(filas.map((x) => x.pais))].sort((a, b) => a.localeCompare(b, "es")), [filas]);
  const ciudades = useMemo(() => [...new Set(filas.filter((x) => !f.pais || x.pais === f.pais).map((x) => x.ciudad))].sort((a, b) => a.localeCompare(b, "es")), [filas, f.pais]);
  const conAlerta = useMemo(() => filas.filter((x) => x.alertas.length && (!alertaSel || x.alertas.some((a) => a.tipo === alertaSel))), [filas, alertaSel]);
  const abierta = detalle ? filas.find((x) => x.id === detalle) ?? null : null;
  const r = data?.resumen;
  const hora = data ? new Date(data.actualizado).toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit", timeZone: "America/Bogota" }) : "";
  const faltan = data ? FORMULARIOS.flatMap((fo) => data.faltantes[fo].map((c) => `${FORMULARIO_TXT[fo]}: ${FALTA_TXT[c] ?? c}`)) : [];
  const noAutorizan = r ? FORMULARIOS.reduce((t, fo) => t + r.indicadores[fo].noAutorizan, 0) : 0;
  const sinTerminar = r ? FORMULARIOS.reduce((t, fo) => t + r.indicadores[fo].sinTerminar, 0) : 0;
  const totalAlertas = r ? Object.values(r.alertas).reduce((a, b) => a + b, 0) : 0;

  const poner = (cambios: Filtros) => { setF((x) => ({ ...x, ...cambios })); setLimite(PAGINA); };
  const irARespuestas = (cambios: Filtros) => { setF(cambios); setLimite(PAGINA); setVista("respuestas"); window.scrollTo({ top: 0 }); };

  function descargar() {
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]);
    window.location.assign(`/api/convocatorias/exportar?${q}`);
  }

  async function decidir(id: string, decision: "confirmada" | "descartada" | "deshacer") {
    setGuardando(true);
    try {
      const res = await fetch("/api/convocatorias/decision", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, decision }) });
      if (!res.ok) throw new Error();
      await cargar(true);
      setAviso(decision === "confirmada" ? "Coincidencia confirmada" : decision === "descartada" ? "Coincidencia descartada" : "Decisión deshecha");
      setTimeout(() => setAviso(""), 2500);
    } catch {
      setAviso("No se pudo guardar. Intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  const kicker = user.rol === "monitor" ? `Tus ciudades · ${user.ciudades.join(" · ")}` : "Todas las ciudades";

  return (
    <AppShell user={user} active="convocatorias">
      <div className={m.head}>
        <div>
          <div className={m.kicker}>Convocatorias internas 2027 · {kicker}</div>
          <div className={m.total}>{data ? `${filas.length} ${filas.length === 1 ? "respuesta" : "respuestas"}` : "Cargando…"}</div>
          {data && <div className={s.secNote} style={{ marginTop: 4 }}>Actualizado {hora} · se actualiza solo cada 30 s</div>}
        </div>
        <div className={m.headActions} style={{ width: "auto" }}>
          <button type="button" className={m.dlBtn} onClick={descargar} disabled={!data}>Descargar Excel{vista === "respuestas" && visibles.length !== filas.length ? ` (${visibles.length})` : ""}</button>
        </div>
      </div>

      <div className={s.tabs} role="tablist">
        {([["resumen", "Resumen"], ["respuestas", "Respuestas"], ["alertas", `Alertas${r ? ` (${totalAlertas})` : ""}`]] as [Vista, string][]).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={vista === k} className={`${s.tab} ${vista === k ? s.tabOn : ""}`} onClick={() => setVista(k)}>{label}</button>
        ))}
      </div>

      {faltan.length > 0 && (
        <div className={s.aviso}>El formulario cambió: no encuentro {faltan.join(" · ")}. Esas preguntas quedan vacías hasta ajustar el encabezado (revisa que el texto de la pregunta conserve sus palabras clave).</div>
      )}
      {error && !data && <div className={m.empty}><div className={m.emptyTitle}>No pudimos cargar las convocatorias</div><div className={m.emptyText}><button type="button" className="btn-link" onClick={() => cargar()}>Intentar de nuevo</button></div></div>}
      {!data && !error && <div className={m.skeleton} aria-label="Cargando">{Array.from({ length: 6 }, (_, i) => <i key={i} style={{ width: `${90 - (i % 3) * 15}%` }} />)}</div>}

      {r && vista === "resumen" && (
        <>
          <div className={s.kpis}>
            {FORMULARIOS.map((fo) => {
              const k = r.indicadores[fo];
              return (
                <section key={fo} className={s.kpiCard} aria-label={FORMULARIO_TXT[fo]}>
                  <i className={s.kpiRing} aria-hidden />
                  <div className={s.kpiKicker}>{FORMULARIO_TXT[fo]}</div>
                  <div className={s.kpiTotal}><b>{k.total}</b><span>{k.total === 1 ? "respuesta" : "respuestas"} · {k.hoy} hoy</span></div>
                  <div className={s.kpiBar} aria-hidden>
                    {(["estudiante_2026", "posible", "no_2026"] as EstadoCruce[]).map((e) => <i key={e} style={{ width: `${pct(k[e], k.total)}%`, background: COLOR_ESTADO[e] }} />)}
                  </div>
                  <div className={s.kpiNums}>
                    {(["estudiante_2026", "posible", "no_2026"] as EstadoCruce[]).map((e) => (
                      <button key={e} type="button" className={s.kpiNum} onClick={() => irARespuestas({ formulario: fo, estado: e })}>
                        <b>{k[e]}</b><span><i className={s.dot} style={{ background: COLOR_ESTADO[e] }} />{ESTADO_TXT[e]}</span>
                      </button>
                    ))}
                    <button type="button" className={s.kpiNum} onClick={() => irARespuestas({ formulario: fo, desde: data!.hoy, hasta: data!.hoy })}>
                      <b>{k.hoy}</b><span>Respuestas de hoy</span>
                    </button>
                  </div>
                  {(k.noAutorizan > 0 || k.sinTerminar > 0) && (
                    <div className={s.kpiFoot}>
                      Además, {[
                        k.noAutorizan > 0 && `${k.noAutorizan} no ${k.noAutorizan === 1 ? "autorizó" : "autorizaron"} el tratamiento de datos`,
                        k.sinTerminar > 0 && `${k.sinTerminar} no ${k.sinTerminar === 1 ? "terminó" : "terminaron"} el formulario`,
                      ].filter(Boolean).join(" y ")} (no se muestran ni se cuentan arriba).
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          <div className={s.secHead}>
            <div className={s.secTitle}>Por país y ciudad</div>
            <div className={s.secNote}>Estudiante 2026: ciudad de la app · los demás: la que escribieron</div>
          </div>
          <div className={s.ubGrid}>
            {FORMULARIOS.map((fo) => {
              const n = (u: Ubicacion) => (fo === "monitores" ? u.monitores : u.embajadores);
              const n26 = (u: Ubicacion) => (fo === "monitores" ? u.monitores2026 : u.embajadores2026);
              const del = r.ubicaciones.filter((u) => n(u) > 0);
              return (
                <div key={fo} className={s.ubScroll}>
                  <div className={s.ubTitulo}>{FORMULARIO_TXT[fo]}</div>
                  <table className={s.ubTable}>
                    <thead><tr><th>Ciudad</th><th className={s.num}>Respuestas</th><th className={s.num}>Estudiante 2026</th></tr></thead>
                    <tbody>
                      {paises.map((p) => {
                        const de = del.filter((u) => u.pais === p);
                        if (!de.length) return null;
                        return [
                          <tr key={p} className={s.pais}><td>{p}</td><td className={s.num}>{de.reduce((t, u) => t + n(u), 0)}</td><td className={s.num}>{de.reduce((t, u) => t + n26(u), 0)}</td></tr>,
                          ...de.map((u) => (
                            <tr key={`${p}|${u.ciudad}`}>
                              <td><button type="button" className="btn-link" onClick={() => irARespuestas({ formulario: fo, pais: p, ciudad: u.ciudad })}>{u.ciudad}</button></td>
                              <td className={s.num}>{n(u)}</td><td className={`${s.num} ${s.de26}`}>{n26(u)}</td>
                            </tr>
                          )),
                        ];
                      })}
                      {!del.length && <tr><td colSpan={3}>Sin respuestas todavía.</td></tr>}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>

          <div className={s.secHead}>
            <div className={s.secTitle}>Monitores 2027</div>
            <div className={s.secNote}>{r.monitores.total} {r.monitores.total === 1 ? "respuesta" : "respuestas"}</div>
          </div>
          <div className={s.charts}>
            <section className={s.chart}><div className={s.chartTitle}>Horas semanales</div><Barras datos={r.monitores.horas} total={r.monitores.total} /></section>
            <section className={s.chart}><div className={s.chartTitle}>Martes de 4 a 6 p. m. (Colombia)</div><div className={s.chartSub}>Reunión semanal · 18 a 20 h en Uruguay</div><Barras datos={r.monitores.martes} total={r.monitores.total} color="var(--green)" /></section>
            <section className={s.chart}><div className={s.chartTitle}>Compromiso con toda la cohorte</div><div className={s.chartSub}>1 de marzo al 30 de noviembre de 2027</div><Barras datos={r.monitores.compromiso} total={r.monitores.total} color="var(--green)" /></section>
            <section className={s.chart}><div className={s.chartTitle}>¿Ya fue monitor de Jóvenes creaTIvos?</div><Barras datos={r.monitores.yaFueMonitor} total={r.monitores.total} color="var(--blue)" /></section>
            <section className={s.chart}><div className={s.chartTitle}>Recursos</div><Apiladas filas={r.monitores.recursos.map((x) => ({ nombre: x.recurso, valores: x.valores }))} total={r.monitores.total} /></section>
            <section className={s.chart}><div className={s.chartTitle}>Nivel en herramientas</div><Apiladas filas={r.monitores.herramientas.map((x) => ({ nombre: x.herramienta, valores: x.valores }))} total={r.monitores.total} /></section>
            <section className={`${s.chart} ${s.chartWide}`}><div className={s.chartTitle}>Disponibilidad virtual por día</div><div className={s.chartSub}>Cuántas personas marcaron cada franja</div><Disponibilidad t={r.monitores.virtual} total={r.monitores.total} /></section>
            <section className={`${s.chart} ${s.chartWide}`}><div className={s.chartTitle}>Disponibilidad presencial por día</div><div className={s.chartSub}>Cuántas personas marcaron cada franja</div><Disponibilidad t={r.monitores.presencial} total={r.monitores.total} /></section>
          </div>

          <div className={s.secHead}><div className={s.secTitle}>Embajadores 2027</div></div>
          <div className={s.embCard}>
            <div className={s.embNum}>{r.embajadores.quieren}</div>
            <div className={s.embText}>
              de <b>{r.embajadores.total}</b> {r.embajadores.total === 1 ? "postulación quiere" : "postulaciones quieren"} ser embajador en 2027
              {r.embajadores.noQuieren ? <> · <b>{r.embajadores.noQuieren}</b> dijo que no</> : null}
              {r.embajadores.sinRespuesta ? <> · <b>{r.embajadores.sinRespuesta}</b> sin respuesta</> : null}
            </div>
          </div>
        </>
      )}

      {data && vista === "respuestas" && (
        <>
          <div className={s.filtros}>
            <label className={s.filtro}>Formulario
              <select value={f.formulario ?? ""} onChange={(e) => poner({ formulario: e.target.value })}>
                <option value="">Los dos</option>
                {FORMULARIOS.map((fo) => <option key={fo} value={fo}>{FORMULARIO_TXT[fo]}</option>)}
              </select>
            </label>
            <label className={s.filtro}>País
              <select value={f.pais ?? ""} onChange={(e) => poner({ pais: e.target.value, ciudad: "" })}>
                <option value="">Todos</option>
                {paises.map((p) => <option key={p}>{p}</option>)}
              </select>
            </label>
            <label className={s.filtro}>Ciudad
              <select value={f.ciudad ?? ""} onChange={(e) => poner({ ciudad: e.target.value })}>
                <option value="">Todas</option>
                {ciudades.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label className={s.filtro}>Coincidencia
              <select value={f.estado ?? ""} onChange={(e) => poner({ estado: e.target.value })}>
                <option value="">Todas</option>
                {(Object.keys(ESTADO_TXT) as EstadoCruce[]).map((e) => <option key={e} value={e}>{ESTADO_TXT[e]}</option>)}
              </select>
            </label>
            <label className={s.filtro}>Desde<input type="date" value={f.desde ?? ""} onChange={(e) => poner({ desde: e.target.value })} /></label>
            <label className={s.filtro}>Hasta<input type="date" value={f.hasta ?? ""} onChange={(e) => poner({ hasta: e.target.value })} /></label>
            <label className={s.check}><input type="checkbox" checked={f.alertas === "1"} onChange={(e) => poner({ alertas: e.target.checked ? "1" : "" })} />Con alertas</label>
          </div>
          <label className={m.search}>
            <span className={m.searchIcon} aria-hidden />
            <input type="search" placeholder="Buscar por nombre, correo, documento, celular, ciudad o monitor" value={f.q ?? ""} onChange={(e) => poner({ q: e.target.value })} aria-label="Buscar" />
          </label>
          <div className={s.barra}>
            <span>{visibles.length} de {filas.length} respuestas</span>
            {Object.values(f).some(Boolean) && <button type="button" className={s.limpiar} onClick={() => { setF({}); setLimite(PAGINA); }}>Quitar filtros</button>}
          </div>

          <div className={s.tabla}>
            <div className={s.tHead}><span>Fecha</span><span>Nombre</span><span>Ciudad</span><span>Coincidencia</span><span>En la app</span><span>Formulario</span></div>
            {visibles.slice(0, limite).map((x) => <FilaRespuesta key={x.id} x={x} onAbrir={() => setDetalle(x.id)} />)}
            {!visibles.length && <div className={m.empty}><div className={m.emptyTitle}>Sin respuestas con estos filtros</div><div className={m.emptyText}>Cambia o quita los filtros.</div></div>}
            {visibles.length > limite && <div className={s.mas}><button type="button" className="btn btn-ghost" onClick={() => setLimite((l) => l + PAGINA)}>Ver {Math.min(PAGINA, visibles.length - limite)} más</button></div>}
          </div>
        </>
      )}

      {r && vista === "alertas" && (
        <>
          <div className={s.alertCards}>
            {ALERTAS.map((t) => (
              <button key={t} type="button" className={`${s.alertCard} ${alertaSel === t ? s.alertCardOn : ""}`} onClick={() => setAlertaSel(alertaSel === t ? "" : t)} aria-pressed={alertaSel === t}>
                <b>{r.alertas[t] ?? 0}</b><span>{ALERTA_TXT[t]}</span>
              </button>
            ))}
            <div className={`${s.alertCard} ${s.privado}`} title="Sus datos no se guardan ni se muestran">
              <b>{noAutorizan}</b><span>No autorizaron el tratamiento de datos</span>
            </div>
            <div className={`${s.alertCard} ${s.privado}`} title="No llegaron a la pregunta de autorización: sus datos no se guardan ni se muestran">
              <b>{sinTerminar}</b><span>Formulario sin terminar</span>
            </div>
          </div>
          <div className={s.secNote} style={{ marginTop: 10 }}>Quien no autorizó el tratamiento de datos o no terminó el formulario (p. ej. respondió que no tiene 18 años y el formulario se cerró antes de la autorización) solo se cuenta: la app no guarda ni muestra sus respuestas.</div>
          <div className={s.tabla}>
            <div className={s.tHead}><span>Fecha</span><span>Nombre</span><span>Ciudad</span><span>Coincidencia</span><span>En la app</span><span>Formulario</span></div>
            {conAlerta.map((x) => <FilaRespuesta key={x.id} x={x} onAbrir={() => setDetalle(x.id)} mostrarAlertas />)}
            {!conAlerta.length && <div className={m.empty}><div className={m.emptyTitle}>Sin alertas</div><div className={m.emptyText}>No hay datos dudosos{alertaSel ? " de este tipo" : ""}.</div></div>}
          </div>
        </>
      )}

      {abierta && (
        <div className={m.overlay} onClick={(e) => e.target === e.currentTarget && !guardando && setDetalle(null)}>
          <div className={m.modal} role="dialog" aria-modal="true" aria-labelledby="cv-det">
            <div id="cv-det" className={m.modalTitle}>{abierta.nombre || "Sin nombre"}</div>
            <dl className={s.info}>
              <dt>Formulario</dt><dd>{FORMULARIO_TXT[abierta.formulario]}</dd>
              <dt>Fecha</dt><dd>{abierta.marcaTemporal}</dd>
              <dt>Ciudad</dt><dd>{abierta.ciudadFormulario || "—"}</dd>
              <dt>Correo</dt><dd>{abierta.correo || "—"}</dd>
              <dt>Celular</dt><dd>{abierta.celular || "—"}</dd>
              {abierta.documento && <><dt>Documento</dt><dd>{abierta.documento}</dd></>}
            </dl>
            <DetalleCruce x={abierta} puedeRevisar={puedeRevisar} guardando={guardando} onDecidir={(d) => decidir(abierta.id, d)} />
            {abierta.alertas.length > 0 && <div className={s.alertasDet}>{abierta.alertas.map((a, i) => <div key={i} className={s.alertaDet}><b>{ALERTA_TXT[a.tipo]}:</b> {a.detalle}</div>)}</div>}
            <dl className={s.qa}>
              {abierta.preguntas.map(([q, v]) => <div key={q}><dt>{q}</dt><dd className={v ? "" : s.qaVacia}>{v || "Sin respuesta"}</dd></div>)}
            </dl>
            <div className={m.modalActions} style={{ gridTemplateColumns: "1fr" }}>
              <button type="button" className={m.cancel} onClick={() => setDetalle(null)} disabled={guardando}>Cerrar</button>
            </div>
          </div>
        </div>
      )}
      {aviso && <div className={`${m.toast} ${m.toastOk}`} role="status">{aviso}</div>}
    </AppShell>
  );
}

function FilaRespuesta({ x, onAbrir, mostrarAlertas = false }: { x: FilaConvocatoria; onAbrir: () => void; mostrarAlertas?: boolean }) {
  const app = x.estado === "estudiante_2026" && x.estudiante
    ? [x.estudiante.monitor && `Monitor: ${x.estudiante.monitor}`, x.estudiante.sede && `Sede ${x.estudiante.sede}`].filter(Boolean).join(" · ") || "Sin monitor"
    : x.estado === "posible" && x.candidato ? `¿${x.candidato.nombre}?` : "—";
  return (
    <button type="button" className={s.fila} onClick={onAbrir}>
      <span className={s.fNombre}>{x.nombre || "Sin nombre"}</span>
      <span className={s.fEstado}><span className={`${s.badge} ${CLASE_ESTADO[x.estado]}`}>{ESTADO_TXT[x.estado]}</span>{x.tipo && <span className={s.fTipo}>{x.tipo === "confirmada" ? "Confirmada a mano" : `Por ${TIPO_TXT[x.tipo].toLowerCase()}`}</span>}</span>
      <span className={s.fMeta}>
        <span>{fechaCorta(x.marcaTemporal)}</span>
        <span>{x.ciudad}{x.pais && x.pais !== "Sin país" && x.pais !== x.ciudad ? `, ${x.pais}` : ""}</span>
        <span>{app}</span>
        <span>
          <span className={`${s.fForm} ${x.formulario === "embajadores" ? s.emb : ""}`}>{x.formulario === "monitores" ? "Monitor" : "Embajador"}</span>
          {x.alertas.length > 0 && <><span className={s.alertaMini} title={x.alertas.map((a) => ALERTA_TXT[a.tipo]).join(", ")}>{mostrarAlertas ? x.alertas.map((a) => ALERTA_TXT[a.tipo]).join(" · ") : `${x.alertas.length} ${x.alertas.length === 1 ? "alerta" : "alertas"}`}</span></>}
        </span>
      </span>
    </button>
  );
}

function DetalleCruce({ x, puedeRevisar, guardando, onDecidir }: { x: FilaConvocatoria; puedeRevisar: boolean; guardando: boolean; onDecidir: (d: "confirmada" | "descartada" | "deshacer") => void }) {
  const quien = x.decision ? ` por ${x.decision.por} el ${new Date(x.decision.en).toLocaleDateString("es-CO", { timeZone: "America/Bogota" })}` : "";
  if (x.estado === "estudiante_2026" && x.estudiante) {
    return (
      <div className={`${s.cruce} ${s.cruceOk}`}>
        <b>Estudiante 2026</b> · {x.tipo === "confirmada" ? `mismo nombre y ciudad, confirmado a mano${quien}` : `coincide por ${x.tipo ? TIPO_TXT[x.tipo].toLowerCase() : "—"}`}.<br />
        En la app: {x.estudiante.nombre} · {x.estudiante.ciudad}{x.estudiante.sede ? ` · Sede ${x.estudiante.sede}` : ""} · Monitor: {x.estudiante.monitor || "sin monitor"}
        {puedeRevisar && x.decision?.decision === "confirmada" && <div className={s.decidir}><button type="button" className="btn btn-ghost" disabled={guardando} onClick={() => onDecidir("deshacer")}>Deshacer confirmación</button></div>}
      </div>
    );
  }
  if (x.estado === "posible" && x.candidato) {
    return (
      <div className={`${s.cruce} ${s.crucePosible}`}>
        <b>Posible coincidencia</b> · mismo nombre y ciudad que <b>{x.candidato.nombre}</b> ({x.candidato.ciudad}{x.candidato.sede ? ` · ${x.candidato.sede}` : ""}, monitor {x.candidato.monitor || "sin asignar"}), pero el correo y el celular no coinciden.
        {puedeRevisar
          ? <div className={s.decidir}>
              <button type="button" className="btn btn-green" disabled={guardando} onClick={() => onDecidir("confirmada")}>Sí, es la misma persona</button>
              <button type="button" className="btn btn-ghost" disabled={guardando} onClick={() => onDecidir("descartada")}>No, es otra persona</button>
            </div>
          : <div style={{ marginTop: 6 }}>Coordinación o administración lo confirma o descarta.</div>}
      </div>
    );
  }
  return (
    <div className={`${s.cruce} ${s.cruceNo}`}>
      <b>No está en 2026</b> · no coincide con ningún estudiante 2026 validado por documento, correo ni celular.
      {x.decision?.decision === "descartada" && x.candidato && <> Se descartó la coincidencia con {x.candidato.nombre}{quien}.</>}
      {puedeRevisar && x.decision?.decision === "descartada" && <div className={s.decidir}><button type="button" className="btn btn-ghost" disabled={guardando} onClick={() => onDecidir("deshacer")}>Deshacer descarte</button></div>}
    </div>
  );
}
