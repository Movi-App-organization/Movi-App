import type { Download } from '../../lib/api'
import { getDownloadErrorMessage } from '../../lib/errorMessage'
import { saveBlob } from '../../lib/saveBlob'

export async function runDownload(download: () => Promise<Download>, onError: (message: string) => void) {
  try {
    const { blob, filename } = await download()
    saveBlob(blob, filename)
  } catch (err) {
    onError(getDownloadErrorMessage(err))
  }
}
