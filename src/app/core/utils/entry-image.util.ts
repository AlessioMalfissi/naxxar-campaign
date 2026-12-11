import { ICodexEntrySummary } from '../models';

export const MAX_ENTRY_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_ENTRY_IMAGE_DIMENSION = 1200;

const SUPPORTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
// Smaller images are uploaded untouched, so simple icons keep their original format.
const RESIZE_THRESHOLD_BYTES = 400 * 1024;

const readAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Couldn't read that image. Try another file."));
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.readAsDataURL(file);
    });

const loadImage = (source: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("Couldn't read that image. Try another file."));
        image.src = source;
    });

// Keeps entry images small enough to download alongside the card grid. Large images are scaled
// down and re-encoded; animations and small files are left as they are.
export const prepareEntryImage = async (file: File): Promise<string> => {
    if (!SUPPORTED_TYPES.includes(file.type)) {
        throw new Error('Choose a PNG, JPEG, WebP or GIF image.');
    }
    if (file.size > MAX_ENTRY_IMAGE_BYTES) {
        throw new Error('Choose an image smaller than 5 MB.');
    }

    const source = await readAsDataUrl(file);
    if (file.type === 'image/gif') {
        return source;
    }

    const image = await loadImage(source);
    const largestSide = Math.max(image.width, image.height);
    if (largestSide <= MAX_ENTRY_IMAGE_DIMENSION && file.size <= RESIZE_THRESHOLD_BYTES) {
        return source;
    }

    const scale = Math.min(1, MAX_ENTRY_IMAGE_DIMENSION / Math.max(1, largestSide));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));

    const context = canvas.getContext('2d');
    if (context === null) {
        return source;
    }

    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', 0.85);
};

export const entryImageUrl = (
    baseUrl: string,
    entry: Pick<ICodexEntrySummary, 'section' | 'slug' | 'imageUpdatedAt'>
): string | null => {
    if (entry.imageUpdatedAt === null) {
        return null;
    }

    const version = encodeURIComponent(entry.imageUpdatedAt);
    return `${baseUrl}/entries/${encodeURIComponent(entry.section)}/${encodeURIComponent(entry.slug)}/image?v=${version}`;
};
