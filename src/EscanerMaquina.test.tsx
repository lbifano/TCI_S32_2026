import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import EscanerMaquina from './EscanerMaquina'

// LB-06: el lector de cámara usa zxing; acá se reemplaza por un lector falso que "ve" un código.
const detener = vi.fn()
vi.mock('@zxing/browser', () => ({
  BrowserMultiFormatReader: class {
    decodeFromVideoDevice(_id: unknown, _video: unknown, callback: (r: unknown, e: unknown, c: unknown) => void) {
      setTimeout(() => callback({ getText: () => 'maq-f04' }, undefined, { stop: detener }), 300)
      return Promise.resolve({ stop: detener })
    }
  },
}))

function Formulario() {
  const [codigo, setCodigo] = useState('')
  return (
    <>
      <input aria-label="Código de máquina" value={codigo} onChange={(e) => setCodigo(e.target.value)} />
      <EscanerMaquina onDetect={setCodigo} />
    </>
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Escáner de máquina (LB-06)', () => {
  it('con cámara disponible lee el código en vivo y completa el campo', async () => {
    vi.stubGlobal('isSecureContext', true)
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn() }, configurable: true })
    const user = userEvent.setup()
    render(<Formulario />)

    await user.click(screen.getByRole('button', { name: /escanear código de máquina/i }))
    expect(screen.getByLabelText('Vista de la cámara')).toBeInTheDocument()

    await vi.waitFor(() => expect(screen.getByLabelText('Código de máquina')).toHaveValue('MAQ-F04'))
    expect(detener).toHaveBeenCalled()
    expect(screen.queryByLabelText('Vista de la cámara')).not.toBeInTheDocument()
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true })
  })

  it('sin contexto seguro ofrece la foto del código, que decodifica el backend', async () => {
    vi.stubGlobal('isSecureContext', false)
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 1, codigo: 'MAQ-BT03', nombre: 'Banda', tipo: 'banda', estado: 'operativa', repuestos: [] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<Formulario />)

    await user.click(screen.getByRole('button', { name: /escanear código de máquina/i }))
    expect(screen.getByText(/requiere HTTPS/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Vista de la cámara')).not.toBeInTheDocument()
    await user.upload(screen.getByLabelText('Foto del código de la máquina'), new File(['jpg'], 'qr.jpg', { type: 'image/jpeg' }))

    await vi.waitFor(() => expect(screen.getByLabelText('Código de máquina')).toHaveValue('MAQ-BT03'))
    expect(fetchMock).toHaveBeenCalledWith('/api/maquinas/reconocer', expect.objectContaining({ method: 'POST' }))
  })

  it('si la foto no tiene un código conocido muestra el error y deja el campo para escribirlo', async () => {
    vi.stubGlobal('isSecureContext', false)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ detail: 'Se leyó NO-EXISTE, pero no corresponde a ninguna máquina registrada' }), { status: 404 })))
    const user = userEvent.setup()
    render(<Formulario />)

    await user.click(screen.getByRole('button', { name: /escanear código de máquina/i }))
    await user.upload(screen.getByLabelText('Foto del código de la máquina'), new File(['jpg'], 'qr.jpg', { type: 'image/jpeg' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('NO-EXISTE')
    expect(screen.getByLabelText('Código de máquina')).toHaveValue('')
  })
})
