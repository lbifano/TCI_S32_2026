import { Camera, QrCode, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api } from './api'

// LB-06: identificación de la máquina por su QR / código de barras.
//  - Escaneo en vivo con la cámara (zxing en el navegador). Requiere contexto seguro: HTTPS o localhost.
//  - Alternativa: sacar una foto del código; la decodifica el backend (sirve también por HTTP en la red local).
//  - El ingreso manual del código sigue disponible en el formulario.

function camaraDisponible() {
  return Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia)
}

export default function EscanerMaquina({ onDetect }: { onDetect: (codigo: string) => void }) {
  const [abierto, setAbierto] = useState(false)
  const [error, setError] = useState('')
  const [leyendo, setLeyendo] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const enVivo = abierto && camaraDisponible()

  useEffect(() => {
    if (!enVivo || !video.current) return
    let detener: (() => void) | null = null
    let vigente = true
    import('@zxing/browser')
      .then(({ BrowserMultiFormatReader }) =>
        new BrowserMultiFormatReader().decodeFromVideoDevice(undefined, video.current!, (resultado, _error, controles) => {
          if (!resultado || !vigente) return
          controles.stop()
          setAbierto(false)
          onDetect(resultado.getText().trim().toUpperCase())
        }),
      )
      .then((controles) => {
        if (vigente) detener = () => controles.stop()
        else controles.stop()
      })
      .catch(() => setError('No se pudo abrir la cámara. Sacá una foto del código o escribilo.'))
    return () => {
      vigente = false
      detener?.()
    }
  }, [enVivo, onDetect])

  const desdeFoto = async (foto: File | undefined) => {
    if (!foto) return
    setLeyendo(true)
    setError('')
    try {
      const maquina = await api.reconocerMaquina(foto)
      setAbierto(false)
      onDetect(maquina.codigo)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo leer el código')
    } finally {
      setLeyendo(false)
    }
  }

  if (!abierto) {
    return (
      <button type="button" onClick={() => { setError(''); setAbierto(true) }} className="inline-flex items-center gap-1.5 text-xs font-bold text-steel hover:text-navy">
        <QrCode size={14} /> Escanear código de máquina
      </button>
    )
  }

  return (
    <div className="mt-2 w-full rounded-xl border border-line bg-cloud/50 p-3" role="group" aria-label="Escáner de máquina">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-bold text-navy">{enVivo ? 'Apuntá la cámara al QR o código de barras' : 'Cámara en vivo no disponible (requiere HTTPS)'}</p>
        <button type="button" aria-label="Cerrar escáner" onClick={() => setAbierto(false)} className="text-slate hover:text-navy"><X size={15} /></button>
      </div>
      {enVivo && <video ref={video} aria-label="Vista de la cámara" className="aspect-video w-full rounded-lg bg-navy object-cover" muted playsInline />}
      <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-[0.7rem] font-bold text-navy hover:border-teal">
        <Camera size={13} /> {leyendo ? 'Leyendo…' : 'Sacar foto del código'}
        <input type="file" accept="image/jpeg,image/png" capture="environment" disabled={leyendo} aria-label="Foto del código de la máquina" className="sr-only" onChange={(event) => desdeFoto(event.target.files?.[0])} />
      </label>
      {error && <p role="alert" className="mt-2 text-xs font-semibold text-coral">{error}</p>}
    </div>
  )
}
