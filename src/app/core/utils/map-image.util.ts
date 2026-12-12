export const MAX_MAP_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_MAP_IMAGE_DIMENSION = 4096;
export const MAP_THUMBNAIL_DIMENSION = 480;

const SUPPORTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
// Small maps are uploaded untouched so a hand-drawn sketch keeps its exact pixels.
const RESIZE_THRESHOLD_BYTES = 1024 * 1024;

export interface IPreparedMapImage {
    image: string;
    thumbnail: string;
}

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

const drawToDataUrl = (image: HTMLImageElement, maxDimension: number, quality: number): string | null => {
    const largestSide = Math.max(image.width, image.height);
    const scale = Math.min(1, maxDimension / Math.max(1, largestSide));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));

    const context = canvas.getContext('2d');
    if (context === null) {
        return null;
    }

    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', quality);
};

// Maps are full-page images, so they get a larger cap than entry images plus a small WebP
// thumbnail. The card grid only ever downloads the thumbnail; the viewer streams the full image.
export const prepareMapImage = async (file: File): Promise<IPreparedMapImage> => {
    if (!SUPPORTED_TYPES.includes(file.type)) {
        throw new Error('Choose a PNG, JPEG, WebP or GIF image.');
    }
    if (file.size > MAX_MAP_IMAGE_BYTES) {
        throw new Error('Choose an image smaller than 10 MB.');
    }

    const source = await readAsDataUrl(file);
    const image = await loadImage(source);
    const largestSide = Math.max(image.width, image.height);
    const needsResize =
        file.type !== 'image/gif' && (largestSide > MAX_MAP_IMAGE_DIMENSION || file.size > RESIZE_THRESHOLD_BYTES);

    // Animations are kept as-is; re-encoding would flatten them to a single frame.
    const prepared =
        needsResize && file.type !== 'image/gif'
            ? (drawToDataUrl(image, MAX_MAP_IMAGE_DIMENSION, 0.9) ?? source)
            : source;
    const thumbnail = drawToDataUrl(image, MAP_THUMBNAIL_DIMENSION, 0.72) ?? prepared;

    return { image: prepared, thumbnail };
};
