import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { setToken } from './api'

// Backend simulado: responde por método + ruta y registra lo que se envió.
const usuario = { id: 3, usuario: 'encargado', nombre: 'Encargado Demo', email: 'e@planta.local', rol: 'encargado' }

function repuesto(id: number, codigo: string, nombre: string, fisico: number, reservado: number, umbral: number) {
  return {
    id, codigo, nombre, descripcion: '', stock_fisico: fisico, stock_reservado: reservado,
    stock_disponible: fisico - reservado, umbral_minimo: umbral, bajo_umbral: fisico - reservado <= umbral,
    ubicacion_codigo: 'A-03-12', ubicacion_descripcion: null, maquinas: [{ id: 1, codigo: 'MAQ-F04', nombre: 'Fraccionadora F-04' }],
  }
}

let repuestos = [repuesto(1, 'RP-2048', 'Sello mecánico 32 mm', 4, 0, 1), repuesto(2, 'IN-4421', 'Filtro HEPA H14', 8, 1, 2)]
const enviados: { method: string; path: string; body: unknown }[] = []

const rutas: Record<string, (body: unknown) => [number, unknown]> = {
  'POST /auth/login': () => [200, { access_token: 'token-de-prueba', token_type: 'bearer', usuario }],
  'GET /me': () => [200, usuario],
  'GET /repuestos': () => [200, repuestos],
  'GET /repuestos/codigo/RP-2048': () => [200, repuestos[0]],
  'GET /repuestos/codigo/NO-EXISTE': () => [404, { detail: 'Repuesto no encontrado' }],
  'GET /incidencias': () => [200, [{ id: 7, maquina_id: 1, titulo: 'Pérdida', descripcion: 'Gotea', prioridad: 'alta', estado: 'en_reparacion', turno: 'tarde', reportada_en: new Date().toISOString(), reportada_por_id: 1 }]],
  'GET /maquinas': () => [200, [{ id: 1, codigo: 'MAQ-F04', nombre: 'Fraccionadora F-04', tipo: 'fraccionador', estado: 'operativa', repuestos: [] }]],
  'GET /reparaciones': () => [200, [{ id: 5, tipo: 'correctiva', descripcion: 'Cambio de sello', incidencia_id: 7, estado: 'abierta' }]],
  'GET /movimientos?limite=6': () => [200, []],
  'POST /reparaciones/5/usos': (body) => {
    const { cantidad } = body as { cantidad: number }
    repuestos = [repuesto(1, 'RP-2048', 'Sello mecánico 32 mm', 4 - cantidad, 0, 1), repuestos[1]]
    return [201, {}]
  },
}

beforeEach(() => {
  setToken(null)
  enviados.length = 0
  repuestos = [repuesto(1, 'RP-2048', 'Sello mecánico 32 mm', 4, 0, 1), repuesto(2, 'IN-4421', 'Filtro HEPA H14', 8, 1, 2)]
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    const path = url.replace(/^\/api/, '')
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body
    enviados.push({ method, path, body })
    const handler = rutas[`${method} ${path}`]
    const [status, data] = handler ? handler(body) : [404, { detail: `Sin ruta simulada: ${method} ${path}` }]
    return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function ingresar() {
  const user = userEvent.setup()
  render(<App />)
  await user.type(screen.getByLabelText('Usuario'), 'encargado')
  await user.type(screen.getByLabelText('Contraseña'), 'planta123')
  await user.click(screen.getByRole('button', { name: /ingresar/i }))
  await screen.findByText('Hola, Encargado Demo.')
  return user
}

describe('Planta en orden', () => {
  it('pide iniciar sesión y usa el token en las llamadas siguientes', async () => {
    await ingresar()

    const login = enviados.find((call) => call.path === '/auth/login')
    expect(login?.body).toBeInstanceOf(URLSearchParams)
    const llamadaConToken = vi.mocked(fetch).mock.calls.find(([url]) => url === '/api/repuestos')
    expect((llamadaConToken?.[1]?.headers as Record<string, string>).Authorization).toBe('Bearer token-de-prueba')
  })

  it('permite buscar un repuesto en el inventario', async () => {
    const user = await ingresar()

    await user.click(screen.getAllByRole('button', { name: 'Inventario' })[0])
    const search = screen.getByRole('searchbox', { name: 'Buscar repuestos' })
    await user.type(search, 'HEPA')

    expect(screen.getByText('Filtro HEPA H14')).toBeInTheDocument()
    expect(screen.queryByText('Sello mecánico 32 mm')).not.toBeInTheDocument()
  })

  it('escanea un código, registra el uso en la reparación elegida y refresca el stock', async () => {
    const user = await ingresar()

    await user.click(screen.getAllByRole('button', { name: /escanear repuesto/i })[0])
    await user.type(screen.getByLabelText(/escribí el código/i), 'rp-2048')
    await user.click(screen.getByRole('button', { name: 'Buscar' }))

    expect(await screen.findByText('Confirmar salida')).toBeInTheDocument()
    expect(within(screen.getByRole('dialog')).getByRole('combobox')).toHaveDisplayValue('#5 · INC-7 · Fraccionadora F-04')
    await user.click(screen.getByRole('button', { name: 'Sumar una unidad' }))
    await user.click(screen.getByRole('button', { name: /confirmar y descontar stock/i }))

    expect(await screen.findByText('Stock actualizado')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Uso registrado')
    expect(enviados.find((call) => call.path === '/reparaciones/5/usos')?.body).toEqual({ repuesto_codigo: 'RP-2048', cantidad: 2 })
    await waitFor(() => expect(enviados.filter((call) => call.path === '/repuestos')).toHaveLength(2))
  })

  it('si falla la foto conserva la incidencia creada y reintenta solo el adjunto (LB-08)', async () => {
    const fotos: { id: number; tipo_contenido: string; subida_en: string }[] = []
    let intentos = 0
    const originales = { ...rutas }
    onTestFinished(() => {
      Object.assign(rutas, originales)
    })
    let creada: object | null = null
    rutas['POST /incidencias'] = (body) => {
      creada = { id: 8, maquina_id: 1, ...(body as object), estado: 'abierta', turno: 'tarde', reportada_en: new Date().toISOString(), reportada_por_id: 3 }
      return [201, creada]
    }
    rutas['GET /incidencias'] = () => [200, creada ? [creada] : []]
    rutas['POST /incidencias/8/fotos'] = () => {
      intentos += 1
      if (intentos === 1) return [422, { detail: 'El archivo no es una imagen válida' }]
      fotos.push({ id: 1, tipo_contenido: 'image/png', subida_en: new Date().toISOString() })
      return [201, fotos[0]]
    }
    rutas['GET /incidencias/8/fotos'] = () => [200, fotos]
    rutas['GET /fotos/1'] = () => [200, {}]
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:foto'), revokeObjectURL: vi.fn() }))
    const foto = new File(['png'], 'falla.png', { type: 'image/png' })
    const user = await ingresar()

    await user.click(screen.getAllByRole('button', { name: 'Incidencias' })[0])
    await user.type(screen.getByLabelText(/código de máquina/i), 'MAQ-F04')
    await user.type(screen.getByLabelText(/qué ocurre/i), 'Pérdida')
    await user.type(screen.getByLabelText(/detalle/i), 'Gotea')
    await user.upload(screen.getByLabelText(/adjuntar una foto/i), foto)
    await user.click(screen.getByRole('button', { name: /reportar incidencia/i }))

    expect(await screen.findByRole('status')).toHaveTextContent('INC-8 creada, pero sin foto')
    expect(screen.getByRole('status')).toHaveTextContent('No repitas el reporte')
    expect(screen.getByLabelText(/código de máquina/i)).toHaveValue('')

    await user.upload(await screen.findByLabelText('Adjuntar foto a INC-8'), foto)

    expect(await screen.findByAltText('Foto 1 de INC-8')).toBeInTheDocument()
    expect(enviados.filter((call) => call.method === 'POST' && call.path === '/incidencias')).toHaveLength(1)
    expect(enviados.filter((call) => call.path === '/incidencias/8/fotos' && call.method === 'POST')).toHaveLength(2)
  })

  it('la ficha muestra la historia integral, incluido un pedido pendiente (LB-05)', async () => {
    const fecha = new Date().toISOString()
    rutas['GET /repuestos/1/historia'] = () => [200, [
      { fecha, tipo: 'pedido', cantidad: 5, usuario: 'Mantenimiento Demo', detalle: 'Pedido de compra #3 (urgente) · estado pendiente', referencia: null, pedido_id: 3, reparacion_id: null, maquina: null },
      { fecha, tipo: 'salida', cantidad: 1, usuario: 'Mantenimiento Demo', detalle: 'Usado en correctiva #5 · MAQ-F04', referencia: 'reparacion:5', pedido_id: null, reparacion_id: 5, maquina: 'MAQ-F04' },
    ]]
    const user = await ingresar()

    await user.click(screen.getAllByRole('button', { name: 'Inventario' })[0])
    await user.click(screen.getAllByText('Sello mecánico 32 mm')[0])
    await user.click(await screen.findByRole('button', { name: /ver historial/i }))

    expect(await screen.findByText('Pedido de compra')).toBeInTheDocument()
    expect(screen.getByText(/estado pendiente · Mantenimiento Demo/)).toBeInTheDocument()
    expect(screen.getByText(/Usado en correctiva #5 · MAQ-F04/)).toBeInTheDocument()
    expect(enviados.some((call) => call.path === '/repuestos/1/historia')).toBe(true)
  })

  it('muestra el error del backend cuando el código no existe', async () => {
    const user = await ingresar()

    await user.click(screen.getAllByRole('button', { name: /escanear repuesto/i })[0])
    await user.type(screen.getByLabelText(/escribí el código/i), 'no-existe')
    await user.click(screen.getByRole('button', { name: 'Buscar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Repuesto no encontrado')
  })
})
