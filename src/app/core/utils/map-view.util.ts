export const MIN_MAP_ZOOM = 0.05;
export const MAX_MAP_ZOOM = 8;
// A little breathing room around the map when it is fitted to the screen.
export const FIT_PADDING = 0.96;

export interface IMapSize {
    width: number;
    height: number;
}

export interface IMapPoint {
    x: number;
    y: number;
}

export interface IMapTransform {
    zoom: number;
    x: number;
    y: number;
}

export const clampZoom = (zoom: number): number =>
    Number.isFinite(zoom) ? Math.min(MAX_MAP_ZOOM, Math.max(MIN_MAP_ZOOM, zoom)) : 1;

/** Scale and offset that centre the whole image inside the viewport without cropping it. */
export const fitTransform = (natural: IMapSize, viewport: IMapSize, padding = FIT_PADDING): IMapTransform => {
    if (natural.width <= 0 || natural.height <= 0 || viewport.width <= 0 || viewport.height <= 0) {
        return { zoom: 1, x: 0, y: 0 };
    }

    const zoom = clampZoom(Math.min(viewport.width / natural.width, viewport.height / natural.height) * padding);

    return {
        zoom,
        x: (viewport.width - natural.width * zoom) / 2,
        y: (viewport.height - natural.height * zoom) / 2
    };
};

/** Zooms around a viewport point so the spot under the cursor stays put. */
export const zoomAroundPoint = (current: IMapTransform, point: IMapPoint, factor: number): IMapTransform => {
    const zoom = clampZoom(current.zoom * factor);
    const ratio = zoom / current.zoom;

    return {
        zoom,
        x: point.x - (point.x - current.x) * ratio,
        y: point.y - (point.y - current.y) * ratio
    };
};

/** Converts a click inside an element into a 0-100 percentage, clamped to the element's edges. */
export const percentWithin = (point: IMapPoint, size: IMapSize): IMapPoint => {
    if (size.width <= 0 || size.height <= 0) {
        return { x: 0, y: 0 };
    }

    const clamp = (value: number) => Math.round(Math.min(Math.max(value, 0), 100) * 100) / 100;

    return {
        x: clamp((point.x / size.width) * 100),
        y: clamp((point.y / size.height) * 100)
    };
};
