export interface ImagePixelSize {
  width: number;
  height: number;
}

export const IMAGE_DIMENSION_MAP: Record<string, Record<string, ImagePixelSize>> = {
  '1:1': {
    '1K': { width: 1024, height: 1024 },
    '2K': { width: 2048, height: 2048 },
    '4K': { width: 2880, height: 2880 },
  },
  '3:4': {
    '1K': { width: 768, height: 1024 },
    '2K': { width: 1536, height: 2048 },
    '4K': { width: 2160, height: 2880 },
  },
  '4:3': {
    '1K': { width: 1024, height: 768 },
    '2K': { width: 2048, height: 1536 },
    '4K': { width: 2880, height: 2160 },
  },
  '9:16': {
    '1K': { width: 576, height: 1024 },
    '2K': { width: 1152, height: 2048 },
    '4K': { width: 1620, height: 2880 },
  },
  '16:9': {
    '1K': { width: 1024, height: 576 },
    '2K': { width: 2048, height: 1152 },
    '4K': { width: 2880, height: 1620 },
  },
};

export function resolveImagePixels(
  aspectRatio?: string | null,
  imageSize?: string | null,
): ImagePixelSize | null {
  const ratio = !aspectRatio || aspectRatio === 'auto' ? '1:1' : aspectRatio;
  const size = imageSize || '1K';
  return IMAGE_DIMENSION_MAP[ratio]?.[size] ?? null;
}

export function formatPixelSize(width: number, height: number): string {
  return `${width}x${height}`;
}

export function isGptImageSeriesModel(modelId?: string | null, apiStyle?: string | null): boolean {
  const id = (modelId ?? '').toLowerCase();
  return apiStyle === 'gpt-image' || id.startsWith('gpt-image');
}
