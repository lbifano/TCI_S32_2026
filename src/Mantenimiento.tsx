import { CalendarClock, CheckCircle2, Factory, PackageOpen, Plus, Unlock, Wrench } from 'lucide-react'
import { FormEvent, useCallback, useEffect, useState } from 'react'
import { api, type Incident, type LineaUso, type Maquina, type Part, type Reparacion, type Reserva, type Usuario } from './api'
import { button, Card } from './Compras'

// LB-04: recorridos que antes solo existían en la API.
//  - Preventivo: alta → reserva de repuestos → (liberación por el encargado) → ejecución con informe (RN-05 / RN-10).
//  - Correctiva: (iniciada desde Incidencias) → usos → informe de resolución → cierre de la incidencia.
//  - Máquinas: alta con su lista de repuestos (RN-07).
// Los controles se muestran según el rol; el servidor igual valida cada operación.

type Run = (action: () => Promise<unknown>, title: string, detail: string) => Promise<boolean>

const ESTADO_RESERVA: Record<Reserva['estado'], string> = { activa: 'Activa', liberada: 'Liberada', consumida: 'Consumida' }

function fecha(iso: string | null | undefined) {
  return iso ? new Date(iso).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '—'
}

export default function Mantenimiento({
  user,
  parts,
  machines,
  repairs,
  incidents,
  onChanged,
  onError,
  onNotice,
}: {
  user: Usuario
  parts: Part[]
  machines: Maquina[]
  repairs: Reparacion[]
  incidents: Incident[]
  onChanged: () => Promise<void>
  onError: (error: unknown) => void
  onNotice: (title: string, detail: string) => void
}) {
  const isManager = user.rol === 'encargado'
  const canOperate = isManager || user.rol === 'mantenimiento'
  const [reservas, setReservas] = useState<Reserva[]>([])
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => setReservas(await api.reservas()), [])

  useEffect(() => {
    load().catch(onError)
  }, [load, onError])

  const run: Run = async (action, title, detail) => {
    setBusy(true)
    try {
      await action()
      await Promise.all([load(), onChanged()])
      onNotice(title, detail)
      return true
    } catch (error) {
      onError(error)
      return false
    } finally {
      setBusy(false)
    }
  }

  const partName = (id: number) => {
    const part = parts.find((item) => item.id === id)
    return part ? `${part.code} · ${part.name}` : `Repuesto ${id}`
  }
  const preventivos = repairs.filter((repair) => repair.tipo === 'preventiva').sort((a, b) => b.id - a.id)
  const correctivas = repairs.filter((repair) => repair.tipo === 'correctiva' && repair.estado === 'abierta')

  return (
    <section aria-labelledby="maintenance-title">
      <div className="mb-6">
        <p className="mb-1 font-mono text-[0.68rem] uppercase tracking-[0.16em] text-steel">Preventivos · Correctivas · Máquinas</p>
        <h2 id="maintenance-title" className="text-2xl font-extrabold tracking-[-0.045em] text-navy sm:text-[2rem]">Mantenimiento</h2>
        <p className="mt-1.5 text-sm text-slate">Planificá preventivos con repuestos reservados, cerrá reparaciones con su informe y registrá máquinas.</p>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Card title="Mantenimientos preventivos" subtitle="Las unidades reservadas no se pueden usar en otras reparaciones" icon={<CalendarClock />}>
          {canOperate && <NuevoPreventivo busy={busy} run={run} />}
          <div className="divide-y divide-line/70">
            {preventivos.length === 0 && <p className="px-6 py-8 text-center text-sm text-slate">No hay preventivos.</p>}
            {preventivos.map((repair) => (
              <Preventivo
                key={repair.id}
                repair={repair}
                reservas={reservas.filter((reserva) => reserva.reparacion_id === repair.id)}
                parts={parts}
                partName={partName}
                canOperate={canOperate}
                isManager={isManager}
                busy={busy}
                run={run}
              />
            ))}
          </div>
        </Card>

        <div className="space-y-5">
          <Card title="Reparaciones correctivas en curso" subtitle="Cerralas con el informe de resolución" icon={<Wrench />}>
            <div className="divide-y divide-line/70">
              {correctivas.length === 0 && <p className="px-6 py-8 text-center text-sm text-slate">No hay correctivas abiertas.</p>}
              {correctivas.map((repair) => (
                <Correctiva
                  key={repair.id}
                  repair={repair}
                  incident={incidents.find((item) => item.id === repair.incidencia_id)}
                  partName={partName}
                  canOperate={canOperate}
                  busy={busy}
                  run={run}
                  onError={onError}
                />
              ))}
            </div>
          </Card>

          <Card title="Máquinas" subtitle="Cada máquina con la lista de repuestos a mantener en stock" icon={<Factory />}>
            {isManager && <NuevaMaquina parts={parts} busy={busy} run={run} />}
            <ul className="divide-y divide-line/70">
              {machines.map((machine) => (
                <li key={machine.id} className="px-5 py-3.5 sm:px-6">
                  <p className="text-sm font-bold text-navy"><span className="font-mono text-xs text-steel">{machine.codigo}</span> · {machine.nombre}</p>
                  <p className="mt-0.5 text-xs text-slate">
                    {machine.tipo} · {machine.repuestos.length ? machine.repuestos.map((item) => item.codigo).join(', ') : 'sin repuestos asociados'}
                  </p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </section>
  )
}

function NuevoPreventivo({ busy, run }: { busy: boolean; run: Run }) {
  const [descripcion, setDescripcion] = useState('')
  const [programada, setProgramada] = useState('')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const ok = await run(
      () => api.crearPreventivo(descripcion.trim(), programada ? new Date(programada).toISOString() : null),
      'Preventivo creado',
      'Ya podés reservarle repuestos.',
    )
    if (ok) {
      setDescripcion('')
      setProgramada('')
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-2 border-b border-line bg-cloud/40 px-5 py-4 sm:grid-cols-[1fr_auto_auto] sm:px-6">
      <input required aria-label="Descripción del preventivo" value={descripcion} onChange={(event) => setDescripcion(event.target.value)} placeholder="Ej. Preventivo mensual caldera C-01" className="form-control" />
      <input type="datetime-local" aria-label="Fecha programada" value={programada} onChange={(event) => setProgramada(event.target.value)} className="form-control" />
      <button type="submit" disabled={busy} className={`${button} bg-navy text-white hover:bg-steel`}><Plus size={15} /> Nuevo preventivo</button>
    </form>
  )
}

function Preventivo({
  repair,
  reservas,
  parts,
  partName,
  canOperate,
  isManager,
  busy,
  run,
}: {
  repair: Reparacion
  reservas: Reserva[]
  parts: Part[]
  partName: (id: number) => string
  canOperate: boolean
  isManager: boolean
  busy: boolean
  run: Run
}) {
  const open = repair.estado === 'abierta'
  const [repuesto, setRepuesto] = useState<number | ''>('')
  const [cantidad, setCantidad] = useState(1)
  const [informe, setInforme] = useState('')
  const [liberando, setLiberando] = useState<number | null>(null)
  const [motivo, setMotivo] = useState('')

  const reservar = async (event: FormEvent) => {
    event.preventDefault()
    const ok = await run(() => api.reservar(repair.id, Number(repuesto), cantidad), 'Repuesto reservado', `Reservado para el preventivo #${repair.id}.`)
    if (ok) {
      setRepuesto('')
      setCantidad(1)
    }
  }

  const liberar = async (event: FormEvent) => {
    event.preventDefault()
    if (liberando === null) return
    const ok = await run(() => api.liberarReserva(liberando, motivo.trim()), 'Reserva liberada', 'Se avisó por correo al equipo: el preventivo ya no cuenta con esas unidades.')
    if (ok) {
      setLiberando(null)
      setMotivo('')
    }
  }

  const ejecutar = async (event: FormEvent) => {
    event.preventDefault()
    const ok = await run(() => api.finalizarReparacion(repair.id, informe.trim()), 'Preventivo ejecutado', 'Se descontó el stock reservado y se envió el informe.')
    if (ok) setInforme('')
  }

  return (
    <article className="px-5 py-4 sm:px-6" aria-label={`Preventivo #${repair.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-mono text-xs text-steel">Preventivo #{repair.id}</p>
          <p className="text-sm font-bold text-navy">{repair.descripcion}</p>
          <p className="text-xs text-slate">Programado: {fecha(repair.programada_para)}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-[0.65rem] font-bold ${open ? 'bg-amber/15 text-amber-dark' : 'bg-mint/55 text-teal-dark'}`}>{open ? 'Planificado' : `Ejecutado ${fecha(repair.finalizada_en)}`}</span>
      </div>

      <ul className="mt-2 space-y-1">
        {reservas.length === 0 && <li className="text-xs text-slate">Sin repuestos reservados.</li>}
        {reservas.map((reserva) => (
          <li key={reserva.id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-navy">
            <span>{reserva.cantidad} × {partName(reserva.repuesto_id)} · <span className="text-slate">{ESTADO_RESERVA[reserva.estado]}{reserva.motivo_liberacion ? ` (${reserva.motivo_liberacion})` : ''}</span></span>
            {isManager && open && reserva.estado === 'activa' && (
              <button type="button" onClick={() => setLiberando(reserva.id)} className="inline-flex items-center gap-1 font-bold text-coral hover:underline"><Unlock size={12} /> Liberar</button>
            )}
          </li>
        ))}
      </ul>

      {liberando !== null && (
        <form onSubmit={liberar} className="mt-2 flex flex-wrap gap-2 rounded-xl border border-coral/30 bg-coral/5 p-2">
          <input required autoFocus aria-label="Motivo de la liberación" value={motivo} onChange={(event) => setMotivo(event.target.value)} placeholder="Motivo (queda registrado y se avisa)" className="form-control h-9 flex-1 text-xs" />
          <button type="submit" disabled={busy} className={`${button} bg-coral text-white`}>Confirmar liberación</button>
          <button type="button" onClick={() => setLiberando(null)} className={`${button} text-slate`}>Cancelar</button>
        </form>
      )}

      {canOperate && open && (
        <div className="mt-3 space-y-2">
          <form onSubmit={reservar} className="flex flex-wrap gap-2">
            <select required aria-label={`Repuesto a reservar para el preventivo ${repair.id}`} value={repuesto} onChange={(event) => setRepuesto(Number(event.target.value))} className="form-control h-9 min-w-0 flex-1 text-xs">
              <option value="">Repuesto a reservar…</option>
              {parts.map((part) => <option key={part.id} value={part.id}>{part.code} · {part.name} (disp. {part.physical - part.reserved})</option>)}
            </select>
            <input type="number" min={1} step={1} required aria-label={`Cantidad a reservar para el preventivo ${repair.id}`} value={cantidad} onChange={(event) => setCantidad(Number(event.target.value))} className="form-control h-9 w-20 text-xs" />
            <button type="submit" disabled={busy || repuesto === ''} className={`${button} border border-line text-navy hover:bg-cloud`}><PackageOpen size={14} /> Reservar</button>
          </form>
          <form onSubmit={ejecutar} className="flex flex-wrap gap-2">
            <input required aria-label={`Informe del preventivo ${repair.id}`} value={informe} onChange={(event) => setInforme(event.target.value)} placeholder="Informe de lo realizado" className="form-control h-9 min-w-0 flex-1 text-xs" />
            <button type="submit" disabled={busy} className={`${button} bg-teal text-navy hover:bg-[#20b7a4]`}><CheckCircle2 size={14} /> Ejecutar preventivo</button>
          </form>
        </div>
      )}
      {!open && repair.informe_resolucion && <p className="mt-2 text-xs text-slate">Informe: {repair.informe_resolucion}</p>}
    </article>
  )
}

function Correctiva({
  repair,
  incident,
  partName,
  canOperate,
  busy,
  run,
  onError,
}: {
  repair: Reparacion
  incident: Incident | undefined
  partName: (id: number) => string
  canOperate: boolean
  busy: boolean
  run: Run
  onError: (error: unknown) => void
}) {
  const [usos, setUsos] = useState<LineaUso[] | null>(null)
  const [informe, setInforme] = useState('')

  useEffect(() => {
    api.usos(repair.id).then(setUsos).catch(onError)
  }, [repair.id, onError])

  const cerrar = async (event: FormEvent) => {
    event.preventDefault()
    await run(() => api.finalizarReparacion(repair.id, informe.trim()), 'Reparación cerrada', `La incidencia quedó resuelta y se envió el informe de la reparación #${repair.id}.`)
  }

  return (
    <article className="px-5 py-4 sm:px-6" aria-label={`Reparación #${repair.id}`}>
      <p className="font-mono text-xs text-steel">Reparación #{repair.id}{incident ? ` · INC-${incident.id} · ${incident.machine}` : ''}</p>
      <p className="text-sm font-bold text-navy">{incident?.title ?? repair.descripcion}</p>
      <p className="mt-1 text-xs text-slate">
        Repuestos usados: {usos === null ? '…' : usos.length === 0 ? 'ninguno' : usos.map((uso) => `${uso.cantidad} × ${partName(uso.repuesto_id)}`).join(', ')}
      </p>
      {canOperate && (
        <form onSubmit={cerrar} className="mt-2 flex flex-wrap gap-2">
          <input required aria-label={`Informe de resolución de la reparación ${repair.id}`} value={informe} onChange={(event) => setInforme(event.target.value)} placeholder="Informe de resolución" className="form-control h-9 min-w-0 flex-1 text-xs" />
          <button type="submit" disabled={busy} className={`${button} bg-teal text-navy hover:bg-[#20b7a4]`}><CheckCircle2 size={14} /> Cerrar reparación</button>
        </form>
      )}
    </article>
  )
}

function NuevaMaquina({ parts, busy, run }: { parts: Part[]; busy: boolean; run: Run }) {
  const [codigo, setCodigo] = useState('')
  const [nombre, setNombre] = useState('')
  const [tipo, setTipo] = useState('')
  const [seleccion, setSeleccion] = useState<Set<number>>(new Set())

  const toggle = (id: number) =>
    setSeleccion((actual) => {
      const nueva = new Set(actual)
      if (nueva.has(id)) nueva.delete(id)
      else nueva.add(id)
      return nueva
    })

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const ok = await run(
      () => api.crearMaquina({ codigo: codigo.trim().toUpperCase(), nombre: nombre.trim(), tipo: tipo.trim(), repuesto_ids: [...seleccion] }),
      'Máquina registrada',
      `${codigo.trim().toUpperCase()} quedó registrada con ${seleccion.size} repuestos asociados.`,
    )
    if (ok) {
      setCodigo('')
      setNombre('')
      setTipo('')
      setSeleccion(new Set())
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2 border-b border-line bg-cloud/40 px-5 py-4 sm:px-6">
      <div className="grid gap-2 sm:grid-cols-3">
        <input required aria-label="Código de la nueva máquina" value={codigo} onChange={(event) => setCodigo(event.target.value)} placeholder="MAQ-XXX" className="form-control font-mono uppercase" />
        <input required aria-label="Nombre de la nueva máquina" value={nombre} onChange={(event) => setNombre(event.target.value)} placeholder="Nombre" className="form-control" />
        <input required aria-label="Tipo de la nueva máquina" value={tipo} onChange={(event) => setTipo(event.target.value)} placeholder="Tipo (caldera, banda…)" className="form-control" />
      </div>
      <fieldset>
        <legend className="mb-1 text-xs font-bold text-navy">Repuestos de la máquina</legend>
        <div className="flex flex-wrap gap-1.5">
          {parts.map((part) => (
            <label key={part.id} className={`cursor-pointer rounded-lg border px-2 py-1 text-[0.7rem] ${seleccion.has(part.id) ? 'border-teal bg-mint/40 text-teal-dark' : 'border-line text-slate'}`}>
              <input type="checkbox" className="sr-only" checked={seleccion.has(part.id)} onChange={() => toggle(part.id)} />
              {part.code}
            </label>
          ))}
        </div>
      </fieldset>
      <button type="submit" disabled={busy} className={`${button} bg-navy text-white hover:bg-steel`}><Plus size={15} /> Registrar máquina</button>
    </form>
  )
}
