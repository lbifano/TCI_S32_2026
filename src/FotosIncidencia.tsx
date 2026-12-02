import { Camera, ImageOff, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, type Foto } from './api'

// LB-08: fotos de una incidencia ya creada. Permite verlas y adjuntar (o reintentar) sin repetir el reporte.
export default function FotosIncidencia({
  incidenciaId,
  puedeAdjuntar,
  onError,
}: {
  incidenciaId: number
  puedeAdjuntar: boolean
  onError: (error: unknown) => void
}) {
  const [fotos, setFotos] = useState<Foto[] | null>(null)
  const [urls, setUrls] = useState<Record<number, string>>({})
  const [subiendo, setSubiendo] = useState(false)

  useEffect(() => {
    api.fotos(incidenciaId).then(setFotos).catch(onError)
  }, [incidenciaId, onError])

  useEffect(() => {
    if (!fotos) return
    let vigente = true
    const creadas: string[] = []
    Promise.all(fotos.map(async (foto) => [foto.id, await api.fotoUrl(foto.id)] as const))
      .then((pares) => {
        creadas.push(...pares.map(([, url]) => url))
        if (vigente) setUrls(Object.fromEntries(pares))
      })
      .catch(onError)
    return () => {
      vigente = false
      creadas.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [fotos, onError])

  const adjuntar = async (archivo: File | undefined) => {
    if (!archivo) return
    setSubiendo(true)
    try {
      const foto = await api.subirFoto(incidenciaId, archivo)
      setFotos((actuales) => [...(actuales ?? []), foto])
    } catch (error) {
      onError(error)
    } finally {
      setSubiendo(false)
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-line bg-cloud/45 p-3 sm:ml-[3.4rem]">
      {fotos === null && <p className="text-xs text-slate">Cargando fotos…</p>}
      {fotos?.length === 0 && (
        <p className="inline-flex items-center gap-1.5 text-xs text-slate"><ImageOff size={14} /> Sin fotos adjuntas</p>
      )}
      {fotos && fotos.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={`Fotos de INC-${incidenciaId}`}>
          {fotos.map((foto) => (
            <li key={foto.id}>
              {urls[foto.id] ? (
                <a href={urls[foto.id]} target="_blank" rel="noreferrer">
                  <img src={urls[foto.id]} alt={`Foto ${foto.id} de INC-${incidenciaId}`} className="size-20 rounded-lg object-cover" />
                </a>
              ) : (
                <span className="grid size-20 place-items-center rounded-lg bg-white text-slate"><Camera size={16} /></span>
              )}
            </li>
          ))}
        </ul>
      )}
      {puedeAdjuntar && (
        <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-[0.7rem] font-bold text-navy hover:border-teal">
          <Upload size={13} /> {subiendo ? 'Subiendo…' : 'Adjuntar foto'}
          <input
            type="file"
            accept="image/jpeg,image/png"
            capture="environment"
            disabled={subiendo}
            aria-label={`Adjuntar foto a INC-${incidenciaId}`}
            className="sr-only"
            onChange={(event) => {
              adjuntar(event.target.files?.[0])
              event.target.value = ''
            }}
          />
        </label>
      )}
    </div>
  )
}
