import { MAX_MAP_IMAGE_BYTES, prepareMapImage } from './map-image.util';

interface IFakeCanvas {
    width: number;
    height: number;
    getContext: () => { drawImage: jest.Mock } | null;
    toDataURL: jest.Mock;
}

let imageSize = { width: 800, height: 600 };
let contextAvailable = true;
let imageFails = false;
let readerFails = false;
let canvases: IFakeCanvas[] = [];

const originalCreateElement = document.createElement.bind(document);

class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    width = imageSize.width;
    height = imageSize.height;

    set src(_value: string) {
        queueMicrotask(() => (imageFails ? this.onerror?.() : this.onload?.()));
    }
}

class FakeFileReader {
    result = 'data:image/png;base64,c291cmNl';
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;

    readAsDataURL(): void {
        queueMicrotask(() => (readerFails ? this.onerror?.() : this.onload?.()));
    }
}

const makeFile = (type: string, size: number): File => ({ type, size }) as File;

describe('prepareMapImage', () => {
    beforeEach(() => {
        imageSize = { width: 800, height: 600 };
        contextAvailable = true;
        imageFails = false;
        readerFails = false;
        canvases = [];

        (globalThis as unknown as { FileReader: unknown }).FileReader = FakeFileReader;
        (globalThis as unknown as { Image: unknown }).Image = FakeImage;
        jest.spyOn(document, 'createElement').mockImplementation(((tagName: string): HTMLElement => {
            if (tagName !== 'canvas') {
                return originalCreateElement(tagName);
            }

            const canvas: IFakeCanvas = {
                width: 0,
                height: 0,
                getContext: () => (contextAvailable ? { drawImage: jest.fn() } : null),
                toDataURL: jest.fn((type: string) => `data:${type};base64,canvas-${canvas.width}x${canvas.height}`)
            };
            canvases.push(canvas);
            return canvas as unknown as HTMLElement;
        }) as typeof document.createElement);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('should reject unsupported file types', async () => {
        await expect(prepareMapImage(makeFile('image/svg+xml', 10))).rejects.toThrow(
            'Choose a PNG, JPEG, WebP or GIF image.'
        );
    });

    it('should reject files larger than 10 MB', async () => {
        await expect(prepareMapImage(makeFile('image/png', MAX_MAP_IMAGE_BYTES + 1))).rejects.toThrow(
            'Choose an image smaller than 10 MB.'
        );
    });

    it('should keep a small image untouched and still build a WebP thumbnail', async () => {
        // Act
        const prepared = await prepareMapImage(makeFile('image/png', 200 * 1024));

        // Assert
        expect(prepared.image).toBe('data:image/png;base64,c291cmNl');
        expect(prepared.thumbnail).toBe('data:image/webp;base64,canvas-480x360');
        expect(canvases[0].toDataURL).toHaveBeenCalledWith('image/webp', 0.72);
    });

    it('should downscale a large image to 4096 px before upload', async () => {
        // Arrange
        imageSize = { width: 8000, height: 4000 };

        // Act
        const prepared = await prepareMapImage(makeFile('image/png', 3 * 1024 * 1024));

        // Assert
        expect(canvases[0].width).toBe(4096);
        expect(canvases[0].height).toBe(2048);
        expect(prepared.image).toBe('data:image/webp;base64,canvas-4096x2048');
        expect(canvases[1].width).toBe(480);
        expect(canvases[1].height).toBe(240);
        expect(prepared.thumbnail).toBe('data:image/webp;base64,canvas-480x240');
    });

    it('should keep animations untouched but take a thumbnail from the first frame', async () => {
        // Arrange
        imageSize = { width: 1200, height: 900 };

        // Act
        const prepared = await prepareMapImage(makeFile('image/gif', 2 * 1024 * 1024));

        // Assert
        expect(prepared.image).toBe('data:image/png;base64,c291cmNl');
        expect(canvases[0].width).toBe(480);
        expect(canvases[0].height).toBe(360);
    });

    it('should fall back to the source when the canvas has no 2D context', async () => {
        // Arrange
        contextAvailable = false;
        imageSize = { width: 8000, height: 4000 };

        // Act
        const prepared = await prepareMapImage(makeFile('image/jpeg', 4 * 1024 * 1024));

        // Assert
        expect(prepared.image).toBe('data:image/png;base64,c291cmNl');
        expect(prepared.thumbnail).toBe(prepared.image);
    });

    it('should reject when the browser cannot decode the image', async () => {
        imageFails = true;

        await expect(prepareMapImage(makeFile('image/png', 1024))).rejects.toThrow(
            "Couldn't read that image. Try another file."
        );
    });

    it('should reject when the file cannot be read', async () => {
        readerFails = true;

        await expect(prepareMapImage(makeFile('image/png', 1024))).rejects.toThrow(
            "Couldn't read that image. Try another file."
        );
    });
});
