import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { setToken } from './api'

// LB-04: recorridos completos desde la UI (preventivo, correctiva, máquina) y controles por rol.
// Backend simulado con estado: lo que se crea se devuelve en las lecturas siguientes (persistencia).

type Llamada = { method: string; path: string; body: unknown }
const usuarios = {
  encargado: { id: 3, usuario: 'encargado', nombre: 'Encargado Demo', email: 'e@x', rol: 'encargado' },
  gerencia: { id: 4, usuario: 'gerencia', nombre: 'Gerencia Demo', email: 'g@x', rol: 'gerencia' },
}

let usuario = usuarios.encargado
let enviados: Llamada[] = []
let reparaciones: Record<string, unknown>[] = []
let reservas: Record<string, unknown>[] = []
let maquinas: Record<string, unknown>[] = []

const repuesto = {
  id: 1, codigo: 'RP-2048', nombre: 'Sello mecánico 32 mm', descripcion: '', stock_fisico: 6, stock_reservado: 0,
  stock_disponible: 6, umbral_minimo: 1, bajo_umbral: false, ubicacion_codigo: 'A-03-12', ubicacion_descripcion: null, maquinas: [],
}

function responder(method: string, path: string, body: unknown): [number, unknown] {
  const ruta = `${method} ${path}`
  if (ruta === 'POST /auth/login') return [200, { access_token: 't', token_type: 'bearer', usuario }]
  if (ruta === 'GET /me') return [200, usuario]
  if (ruta === 'GET /repuestos') return [200, [repuesto]]
  if (ruta === 'GET /incidencias') return [200, [{ id: 7, maquina_id: 1, titulo: 'Pérdida en bomba', descripcion: 'Gotea', prioridad: 'alta', estado: 'abierta', turno: 'tarde', reportada_en: new Date().toISOString(), reportada_por_id: 1 }]]
  if (ruta === 'GET /maquinas') return [200, maquinas]
  if (ruta === 'GET /reparaciones') return [200, reparaciones]
  if (ruta === 'GET /reservas') return [200, reservas]
  if (ruta.startsWith('GET /movimientos')) return [200, []]
  if (/^GET \/reparaciones\/\d+\/usos$/.test(ruta)) return [200, [{ id: 1, reparacion_id: 5, repuesto_id: 1, cantidad: 2, registrada_en: '', usuario_id: 2 }]]
  if (ruta === 'POST /reparaciones') {
    const nueva = { id: 20 + reparaciones.length, estado: 'abierta', incidencia_id: null, ...(body as object) }
    reparaciones.push(nueva)
    return [201, nueva]
  }
  if (ruta === 'POST /reservas') {
    const nueva = { id: 30 + reservas.length, estado: 'activa', creada_en: '', creada_por_id: 3, liberada_por_id: null, motivo_liberacion: null, ...(body as object) }
    reservas.push(nueva)
    return [201, nueva]
  }
  const liberar = ruta.match(/^POST \/reservas\/(\d+)\/liberar$/)
  if (liberar) {
    const reserva = reservas.find((r) => r.id === Number(liberar[1]))!
    Object.assign(reserva, { estado: 'liberada', motivo_liberacion: (body as { motivo: string }).motivo })
    return [200, reserva]
  }
  const finalizar = ruta.match(/^POST \/reparaciones\/(\d+)\/finalizar$/)
  if (finalizar) {
    const reparacion = reparaciones.find((r) => r.id === Number(finalizar[1]))!
    Object.assign(reparacion, { estado: 'finalizada', informe_resolucion: (body as { informe: string }).informe })
    reservas.filter((r) => r.reparacion_id === reparacion.id && r.estado === 'activa').forEach((r) => (r.estado = 'consumida'))
    return [200, reparacion]
  }
  if (ruta === 'POST /maquinas') {
    const datos = body as { codigo: string; nombre: string; tipo: string; repuesto_ids: number[] }
    const nueva = { id: 9, estado: 'operativa', ...datos, repuestos: datos.repuesto_ids.map(() => ({ id: 1, codigo: 'RP-2048', nombre: '' })) }
    maquinas.push(nueva)
    return [201, nueva]
  }
  return [404, { detail: `Sin ruta simulada: ${ruta}` }]
}

beforeEach(() => {
  setToken(null)
  usuario = usuarios.encargado
  enviados = []
  reparaciones = [{ id: 5, tipo: 'correctiva', descripcion: 'Cambio de sello', incidencia_id: 7, estado: 'abierta' }]
  reservas = []
  maquinas = [{ id: 1, codigo: 'MAQ-F04', nombre: 'Fraccionadora F-04', tipo: 'fraccionador', estado: 'operativa', repuestos: [] }]
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    const path = url.replace(/^\/api/, '')
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body
    enviados.push({ method, path, body })
    const [status, data] = responder(method, path, body)
    return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function ingresar(como: keyof typeof usuarios) {
  usuario = usuarios[como]
  const user = userEvent.setup()
  render(<App />)
  await user.type(screen.getByLabelText('Usuario'), como)
  await user.type(screen.getByLabelText('Contraseña'), 'x')
  await user.click(screen.getByRole('button', { name: /ingresar/i }))
  await screen.findByText(`Hola, ${usuario.nombre}.`)
  return user
}

const posts = (path: string) => enviados.filter((c) => c.method === 'POST' && c.path === path).map((c) => c.body)

describe('LB-04: recorridos de mantenimiento desde la UI', () => {
  it('preventivo: alta → reserva → liberación con motivo → nueva reserva → ejecución', async () => {
    const user = await ingresar('encargado')
    await user.click(screen.getAllByRole('button', { name: 'Mantenimiento' })[0])

    await user.type(screen.getByLabelText('Descripción del preventivo'), 'Preventivo mensual')
    await user.click(screen.getByRole('button', { name: /nuevo preventivo/i }))
    const preventivo = await screen.findByRole('article', { name: 'Preventivo #21' })
    expect(posts('/reparaciones')).toEqual([{ tipo: 'preventiva', descripcion: 'Preventivo mensual', programada_para: null }])

    await user.selectOptions(within(preventivo).getByLabelText(/repuesto a reservar/i), '1')
    await user.clear(within(preventivo).getByLabelText(/cantidad a reservar/i))
    await user.type(within(preventivo).getByLabelText(/cantidad a reservar/i), '2')
    await user.click(within(preventivo).getByRole('button', { name: /reservar/i }))
    expect(await within(preventivo).findByText(/2 × RP-2048/)).toHaveTextContent('Activa')
    expect(posts('/reservas')).toEqual([{ reparacion_id: 21, repuesto_id: 1, cantidad: 2 }])

    await user.click(within(preventivo).getByRole('button', { name: /liberar/i }))
    await user.type(within(preventivo).getByLabelText('Motivo de la liberación'), 'Se posterga')
    await user.click(within(preventivo).getByRole('button', { name: /confirmar liberación/i }))
    expect(await within(preventivo).findByText(/Liberada \(Se posterga\)/)).toBeInTheDocument()
    expect(posts('/reservas/30/liberar')).toEqual([{ motivo: 'Se posterga' }])

    await user.selectOptions(within(preventivo).getByLabelText(/repuesto a reservar/i), '1')
    await user.click(within(preventivo).getByRole('button', { name: /reservar/i }))
    await user.type(within(preventivo).getByLabelText(/informe del preventivo/i), 'Cambio de sellos hecho')
    await user.click(within(preventivo).getByRole('button', { name: /ejecutar preventivo/i }))

    expect(await within(preventivo).findByText(/Ejecutado/)).toBeInTheDocument()
    expect(within(preventivo).getByText(/1 × RP-2048/)).toHaveTextContent('Consumida')
    expect(posts('/reparaciones/21/finalizar')).toEqual([{ informe: 'Cambio de sellos hecho' }])
  }, 45000)

  it('correctiva: muestra los usos y se cierra con el informe de resolución', async () => {
    const user = await ingresar('encargado')
    await user.click(screen.getAllByRole('button', { name: 'Mantenimiento' })[0])

    const reparacion = await screen.findByRole('article', { name: 'Reparación #5' })
    expect(within(reparacion).getByText(/INC-7/)).toBeInTheDocument()
    expect(await within(reparacion).findByText(/2 × RP-2048/)).toBeInTheDocument()
    await user.type(within(reparacion).getByLabelText(/informe de resolución/i), 'Se cambió el sello')
    await user.click(within(reparacion).getByRole('button', { name: /cerrar reparación/i }))

    expect(posts('/reparaciones/5/finalizar')).toEqual([{ informe: 'Se cambió el sello' }])
    expect(await screen.findByText('No hay correctivas abiertas.')).toBeInTheDocument()
  })

  it('alta de máquina con su lista de repuestos', async () => {
    const user = await ingresar('encargado')
    await user.click(screen.getAllByRole('button', { name: 'Mantenimiento' })[0])

    await user.type(screen.getByLabelText('Código de la nueva máquina'), 'maq-x1')
    await user.type(screen.getByLabelText('Nombre de la nueva máquina'), 'Envasadora X1')
    await user.type(screen.getByLabelText('Tipo de la nueva máquina'), 'envasadora')
    await user.click(screen.getByRole('checkbox', { name: 'RP-2048' }))
    await user.click(screen.getByRole('button', { name: /registrar máquina/i }))

    expect(posts('/maquinas')).toEqual([{ codigo: 'MAQ-X1', nombre: 'Envasadora X1', tipo: 'envasadora', repuesto_ids: [1] }])
    expect(await screen.findByText(/Envasadora X1/)).toBeInTheDocument()
  })

  it('gerencia solo consulta: no ve controles de escritura', async () => {
    const user = await ingresar('gerencia')

    await user.click(screen.getAllByRole('button', { name: 'Mantenimiento' })[0])
    expect(await screen.findByRole('article', { name: 'Reparación #5' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /nuevo preventivo/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /cerrar reparación/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /registrar máquina/i })).not.toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'Incidencias' })[0])
    expect(screen.queryByRole('button', { name: /reportar incidencia/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /iniciar reparación/i })).not.toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'Inventario' })[0])
    await user.click(screen.getAllByText('Sello mecánico 32 mm')[0])
    expect(await screen.findByRole('button', { name: /ver historial/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ingresar stock/i })).not.toBeInTheDocument()

    expect(enviados.filter((c) => c.method === 'POST' && c.path !== '/auth/login')).toEqual([])
  })
})
