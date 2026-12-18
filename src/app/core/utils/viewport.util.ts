export const PHONE_MAX_WIDTH = 599;
export const TABLET_MAX_WIDTH = 1023;
export const PHONE_AND_BELOW_QUERY = `(max-width: ${PHONE_MAX_WIDTH}px)`;
export const TABLET_AND_BELOW_QUERY = `(max-width: ${TABLET_MAX_WIDTH}px)`;

export type ViewportLayout = 'phone' | 'tablet' | 'desktop';

export function viewportLayoutForWidth(width: number): ViewportLayout {
    if (!Number.isFinite(width) || width < 0) {
        throw new RangeError('Viewport width must be a finite, non-negative number.');
    }

    if (width <= PHONE_MAX_WIDTH) {
        return 'phone';
    }

    if (width <= TABLET_MAX_WIDTH) {
        return 'tablet';
    }

    return 'desktop';
}

export function isCompactViewport(width: number): boolean {
    return viewportLayoutForWidth(width) !== 'desktop';
}
