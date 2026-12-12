import { clampZoom, fitTransform, MAX_MAP_ZOOM, MIN_MAP_ZOOM, percentWithin, zoomAroundPoint } from './map-view.util';

describe('map view utilities', () => {
    describe('clampZoom', () => {
        it('should keep zoom values inside the supported range', () => {
            expect(clampZoom(1)).toBe(1);
            expect(clampZoom(0.0001)).toBe(MIN_MAP_ZOOM);
            expect(clampZoom(1000)).toBe(MAX_MAP_ZOOM);
        });

        it('should fall back to 1 for non-finite values', () => {
            expect(clampZoom(Number.NaN)).toBe(1);
            expect(clampZoom(Number.POSITIVE_INFINITY)).toBe(1);
        });
    });

    describe('fitTransform', () => {
        it('should fit the whole image and centre it', () => {
            // Act
            const transform = fitTransform({ width: 500, height: 400 }, { width: 1000, height: 800 });

            // Assert
            expect(transform.zoom).toBeCloseTo(1.92);
            expect(transform.x).toBeCloseTo(20);
            expect(transform.y).toBeCloseTo(16);
        });

        it('should use the limiting axis for tall images', () => {
            // Act
            const transform = fitTransform({ width: 400, height: 2000 }, { width: 1000, height: 800 });

            // Assert
            expect(transform.zoom).toBeCloseTo((800 / 2000) * 0.96);
            expect(transform.x).toBeGreaterThan(0);
            expect(transform.y).toBeCloseTo(16);
        });

        it('should return a neutral transform when either size is missing', () => {
            expect(fitTransform({ width: 0, height: 0 }, { width: 1000, height: 800 })).toEqual({
                zoom: 1,
                x: 0,
                y: 0
            });
            expect(fitTransform({ width: 500, height: 400 }, { width: 0, height: 0 })).toEqual({
                zoom: 1,
                x: 0,
                y: 0
            });
        });
    });

    describe('zoomAroundPoint', () => {
        it('should keep the point under the cursor fixed while zooming in', () => {
            // Arrange
            const current = { zoom: 1, x: 0, y: 0 };
            const point = { x: 100, y: 50 };

            // Act
            const next = zoomAroundPoint(current, point, 2);

            // Assert
            expect(next.zoom).toBe(2);
            expect(next.x).toBe(-100);
            expect(next.y).toBe(-50);
            // The point stays visually fixed: point' = offset + point * zoom.
            expect(next.x + point.x * next.zoom).toBe(point.x);
            expect(next.y + point.y * next.zoom).toBe(point.y);
        });

        it('should clamp the zoom without breaking the anchor point', () => {
            // Act
            const next = zoomAroundPoint({ zoom: MAX_MAP_ZOOM, x: 0, y: 0 }, { x: 10, y: 10 }, 2);

            // Assert
            expect(next.zoom).toBe(MAX_MAP_ZOOM);
            expect(next.x).toBe(0);
        });
    });

    describe('percentWithin', () => {
        it('should convert a point into percentages of the element', () => {
            expect(percentWithin({ x: 250, y: 100 }, { width: 500, height: 400 })).toEqual({ x: 50, y: 25 });
        });

        it('should clamp and round percentages', () => {
            expect(percentWithin({ x: -20, y: 900 }, { width: 500, height: 400 })).toEqual({ x: 0, y: 100 });
            expect(percentWithin({ x: 123.456, y: 0 }, { width: 500, height: 400 })).toEqual({ x: 24.69, y: 0 });
        });

        it('should return the origin for a zero-sized element', () => {
            expect(percentWithin({ x: 10, y: 10 }, { width: 0, height: 0 })).toEqual({ x: 0, y: 0 });
        });
    });
});
