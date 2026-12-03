import { DefaultAzureCredential } from '@azure/identity';
import { BlobServiceClient } from '@azure/storage-blob';
import { cuentaStorage } from '../config';

// Identidad administrada de la Function (rol «Storage Blob Data Contributor»); en local, «az login».
let servicio: BlobServiceClient | null = null;
function cliente(): BlobServiceClient {
  servicio ??= new BlobServiceClient(`https://${cuentaStorage()}.blob.core.windows.net`, new DefaultAzureCredential());
  return servicio;
}

export async function subirBlob(contenedor: string, ruta: string, datos: Buffer, tipo: string): Promise<void> {
  await cliente().getContainerClient(contenedor).getBlockBlobClient(ruta).uploadData(datos, {
    blobHTTPHeaders: { blobContentType: tipo },
  });
}

export async function leerBlob(contenedor: string, ruta: string): Promise<Buffer> {
  return cliente().getContainerClient(contenedor).getBlockBlobClient(ruta).downloadToBuffer();
}
