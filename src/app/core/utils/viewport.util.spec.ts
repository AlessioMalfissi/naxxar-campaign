import {
    isCompactViewport,
    PHONE_AND_BELOW_QUERY,
    PHONE_MAX_WIDTH,
    TABLET_AND_BELOW_QUERY,
    TABLET_MAX_WIDTH,
    viewportLayoutForWidth
} from './viewport.util';

describe('viewport util', () => {
    it('should expose breakpoints matching the stylesheet media queries', () => {
        // Arrange
        const expectedPhoneQuery = '(max-width: 599px)';
        const expectedTabletQuery = '(max-width: 1023px)';

        // Act
        const phoneQuery = PHONE_AND_BELOW_QUERY;
        const tabletQuery = TABLET_AND_BELOW_QUERY;

        // Assert
        expect(PHONE_MAX_WIDTH).toBe(599);
        expect(TABLET_MAX_WIDTH).toBe(1023);
        expect(phoneQuery).toBe(expectedPhoneQuery);
        expect(tabletQuery).toBe(expectedTabletQuery);
    });

    it('should classify a zero width viewport as phone', () => {
        // Arrange / Act
        const layout = viewportLayoutForWidth(0);

        // Assert
        expect(layout).toBe('phone');
    });

    it('should classify a typical phone width as phone', () => {
        // Arrange / Act
        const layout = viewportLayoutForWidth(390);

        // Assert
        expect(layout).toBe('phone');
    });

    it('should classify the largest phone width as phone', () => {
        // Arrange / Act
        const layout = viewportLayoutForWidth(599);

        // Assert
        expect(layout).toBe('phone');
    });

    it('should classify the first width past the phone breakpoint as tablet', () => {
        // Arrange / Act
        const layout = viewportLayoutForWidth(600);

        // Assert
        expect(layout).toBe('tablet');
    });

    it('should classify a typical tablet width as tablet', () => {
        // Arrange / Act
        const layout = viewportLayoutForWidth(768);

        // Assert
        expect(layout).toBe('tablet');
    });

    it('should classify the largest tablet width as tablet', () => {
        // Arrange / Act
        const layout = viewportLayoutForWidth(1023);

        // Assert
        expect(layout).toBe('tablet');
    });

    it('should classify the first width past the tablet breakpoint as desktop', () => {
        // Arrange / Act
        const layout = viewportLayoutForWidth(1024);

        // Assert
        expect(layout).toBe('desktop');
    });

    it('should report compact viewports for phones and tablets only', () => {
        // Arrange / Act
        const phone = isCompactViewport(390);
        const tablet = isCompactViewport(768);
        const desktop = isCompactViewport(1280);

        // Assert
        expect(phone).toBe(true);
        expect(tablet).toBe(true);
        expect(desktop).toBe(false);
    });

    it('should reject negative widths', () => {
        // Arrange / Act / Assert
        expect(() => viewportLayoutForWidth(-1)).toThrow(RangeError);
    });

    it('should reject non-finite widths', () => {
        // Arrange / Act / Assert
        expect(() => viewportLayoutForWidth(Number.NaN)).toThrow(RangeError);
        expect(() => viewportLayoutForWidth(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    });
});
