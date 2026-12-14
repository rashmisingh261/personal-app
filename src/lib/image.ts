/** Downscale + re-encode a photo to JPEG (max 1600px) so uploads stay small and fit the free storage tier. */
export const MAX_RAW_BYTES = 25 * 1024 * 1024
export async function prepareImage(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && !file.type.startsWith('image/')) throw new Error('Please choose an image file')
  if (file.size > MAX_RAW_BYTES) throw new Error('That photo is too large (25 MB max)')
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('This image format can’t be read by your browser. Try a JPEG or PNG.') })
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  bmp.close()
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.82))
  if (!blob) throw new Error('Could not process the image')
  if (blob.size > 5 * 1024 * 1024) throw new Error('Photo is still over 5 MB after resizing')
  return blob
}
