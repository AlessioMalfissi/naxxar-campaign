import { HttpError } from './http-error.js';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const IMAGE_DATA_URL_PATTERN = /^data:(image\/(?:png|jpe?g|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/i;

// Shared by entry and campaign-map image uploads: both travel as data URLs inside JSON and are
// stored in a dedicated collection rather than on the owning document.
export const parseImageDataUrl = (value, { maxBytes = MAX_IMAGE_BYTES, tooLargeMessage } = {}) => {
    if (typeof value !== 'string') {
        throw new HttpError(400, 'An image is required.');
    }

    const match = IMAGE_DATA_URL_PATTERN.exec(value);
    if (match === null) {
        throw new HttpError(400, 'The image must be a PNG, JPEG, WebP or GIF file.');
    }

    const data = Buffer.from(match[2], 'base64');
    if (data.length === 0) {
        throw new HttpError(400, 'The image is empty.');
    }
    if (data.length > maxBytes) {
        throw new HttpError(413, tooLargeMessage ?? 'The image must be 5 MB or smaller.');
    }

    return { contentType: match[1].toLowerCase().replace('image/jpg', 'image/jpeg'), data: match[2] };
};
