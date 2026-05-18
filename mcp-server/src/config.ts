export const PORT = parseInt(process.env.PORT ?? '3001', 10);
export const SNCF_API_KEY = process.env.SNCF_API_KEY ?? '';
export const SNCF_BASE_URL = 'https://api.sncf.com/v1';

export function getAuthHeader(): string {
  return 'Basic ' + Buffer.from(SNCF_API_KEY + ':').toString('base64');
}
