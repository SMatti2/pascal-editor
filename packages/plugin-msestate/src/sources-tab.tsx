'use client'

import { Loader2, Plus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { errorMessage, thumbnailUrl } from './http'
import {
  EXISTING,
  type Filing,
  INSPIRATION,
  listSourceImages,
  loadFiling,
  PLACE,
  PRODUCTS,
  referenceGroups,
  type SourceImage,
  uploadSourceImage,
} from './sources'
import { FOCUS } from './ui'
import { Viewer } from './viewer'

/** One group of project images, three per row; any opens full screen; `folder` adds an upload. */
function Shelf({
  sceneId,
  title,
  images,
  folder,
  onUploaded,
}: {
  sceneId: string
  title: string
  images: SourceImage[]
  folder?: string
  onUploaded: () => Promise<void>
}) {
  const [open, setOpen] = useState<number | null>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const upload = async (file: File | undefined) => {
    if (!file || !folder) return
    setUploading(true)
    try {
      await uploadSourceImage(sceneId, file, folder)
      await onUploaded()
      setError(null)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setUploading(false)
    }
  }
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="flex justify-between font-medium text-muted-foreground text-xs">
        <span>{title}</span>
        <span className="tabular-nums">{images.length}</span>
      </h3>
      <div className="grid grid-cols-3 gap-1.5">
        {images.map((image, index) => (
          <button
            aria-label={`Apri ${image.name}`}
            className={`overflow-hidden rounded-md ring-1 ring-border/50 hover:ring-border ${FOCUS}`}
            key={image.relative}
            onClick={() => setOpen(index)}
            title={image.caption || image.relative}
            type="button"
          >
            <img
              alt=""
              className="aspect-square w-full object-cover"
              src={thumbnailUrl(sceneId, image.path, 192)}
            />
          </button>
        ))}
        {folder && (
          <label
            className="flex aspect-square cursor-pointer flex-col items-center justify-center rounded-md border border-border/60 border-dashed text-muted-foreground text-xs focus-within:ring-2 focus-within:ring-ring hover:text-foreground"
            title="Carica un’immagine (PNG, JPEG, WebP)"
          >
            {uploading ? (
              <Loader2 aria-hidden className="size-4 animate-spin" />
            ) : (
              <Plus aria-hidden className="size-4" />
            )}
            <span>{uploading ? 'Carico' : 'Carica'}</span>
            <input
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              disabled={uploading}
              onChange={(event) => upload(event.target.files?.[0])}
              type="file"
            />
          </label>
        )}
      </div>
      {error && <p className="text-destructive text-xs">{error}</p>}
      <Viewer
        index={open}
        items={images.map((image) => ({
          src: thumbnailUrl(sceneId, image.path, 1920),
          alt: image.name,
          caption: image.caption || image.relative,
        }))}
        onIndex={setOpen}
      />
    </section>
  )
}

/** The images under `sources/<prefix>`, reloaded on demand (after an upload). */
function useSourceImages(sceneId: string, prefix: string) {
  const [images, setImages] = useState<SourceImage[]>([])
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(
    () =>
      listSourceImages(sceneId, prefix).then(
        (list) => {
          setImages(list)
          setError(null)
        },
        (failure) => setError(errorMessage(failure)),
      ),
    [sceneId, prefix],
  )
  useEffect(() => {
    void reload()
  }, [reload])
  return { images, error, reload }
}

/** The archive's filing, loaded once per scene; null until it arrives or when it cannot. */
function useFiling(sceneId: string) {
  const [filing, setFiling] = useState<Filing | null>(null)
  useEffect(() => {
    loadFiling(sceneId).then(setFiling, () => setFiling(null))
  }, [sceneId])
  return filing
}

/** Images with their room and caption, kept to one room when one is chosen. */
function filed(images: SourceImage[], filing: Filing | null, room: string) {
  return images
    .map((image) => ({ ...image, ...filing?.byPath.get(image.path) }))
    .filter((image) => !room || image.room === room)
}

/** Luogo: the place as it is (`sources/photos/`), and its details kept or copied (`refs/esistente/`),
 * filtered by the room Studio filed them under. */
export function PlaceTab({ sceneId }: { sceneId: string }) {
  const photos = useSourceImages(sceneId, PLACE)
  const details = useSourceImages(sceneId, EXISTING)
  const filing = useFiling(sceneId)
  const [room, setRoom] = useState('')
  const error = photos.error ?? details.error
  const used = new Set([...(filing?.byPath.values() ?? [])].map((f) => f.room).filter(Boolean))
  const rooms = Object.entries(filing?.rooms ?? {}).filter(([id]) => used.has(id))
  return (
    <div className="flex flex-col gap-5">
      {rooms.length > 0 && (
        <label className="flex items-center justify-between gap-2 text-muted-foreground text-xs">
          Ambiente
          <select
            className="rounded-md border border-border bg-transparent px-2 py-1 text-foreground"
            onChange={(event) => setRoom(event.target.value)}
            value={room}
          >
            <option value="">Tutti</option>
            {rooms.map(([id, item]) => (
              <option key={id} value={id}>
                {item.label || id}
              </option>
            ))}
          </select>
        </label>
      )}
      <Shelf
        folder={PLACE}
        images={filed(photos.images, filing, room)}
        onUploaded={photos.reload}
        sceneId={sceneId}
        title="Foto del luogo"
      />
      <Shelf
        folder={EXISTING}
        images={filed(details.images, filing, room)}
        onUploaded={details.reload}
        sceneId={sceneId}
        title="Dettagli da tenere o copiare"
      />
      {error && <p className="text-destructive text-xs">{error}</p>}
    </div>
  )
}

/** Riferimenti: inspiration, and the products and finishes that will really be installed. */
export function ReferencesTab({ sceneId }: { sceneId: string }) {
  const { images, error, reload } = useSourceImages(sceneId, 'refs/')
  const { inspiration, products, unsorted } = referenceGroups(images)
  return (
    <div className="flex flex-col gap-5">
      <Shelf
        folder={INSPIRATION}
        images={inspiration}
        onUploaded={reload}
        sceneId={sceneId}
        title="Ispirazione"
      />
      <Shelf
        folder={PRODUCTS}
        images={products}
        onUploaded={reload}
        sceneId={sceneId}
        title="Prodotti e finiture da posare"
      />
      {unsorted.length > 0 && (
        <Shelf images={unsorted} onUploaded={reload} sceneId={sceneId} title="Da smistare" />
      )}
      {error && <p className="text-destructive text-xs">{error}</p>}
    </div>
  )
}
