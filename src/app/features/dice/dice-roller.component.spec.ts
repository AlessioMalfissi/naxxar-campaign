import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';

import { DiceService } from '@core/services/dice.service';
import { DiceRollerComponent } from './dice-roller.component';

describe('DiceRollerComponent', () => {
    let fixture: ComponentFixture<DiceRollerComponent>;
    let service: DiceService;

    const element = <T extends HTMLElement = HTMLElement>(selector: string): T | null =>
        fixture.nativeElement.querySelector(selector) as T | null;
    const elements = <T extends HTMLElement = HTMLElement>(selector: string): T[] =>
        Array.from(fixture.nativeElement.querySelectorAll(selector)) as T[];
    const text = (selector: string): string => element(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const click = (selector: string): void => {
        element<HTMLButtonElement>(selector)?.click();
        fixture.detectChanges();
    };

    beforeEach(async () => {
        localStorage.clear();
        await TestBed.configureTestingModule({
            imports: [DiceRollerComponent, NoopAnimationsModule]
        }).compileComponents();

        service = TestBed.inject(DiceService);
        fixture = TestBed.createComponent(DiceRollerComponent);
        fixture.detectChanges();
    });

    afterEach(() => {
        fixture.destroy();
        jest.useRealTimers();
        localStorage.clear();
    });

    it('should show a launcher button and keep the tray closed initially', () => {
        // Assert
        expect(element('.cdx-dice-launcher')).not.toBeNull();
        expect(element('.cdx-dice-launcher')?.getAttribute('aria-expanded')).toBe('false');
        expect(element('.cdx-dice-tray')).toBeNull();
    });

    it('should open and close the tray from the launcher, close button and Escape', () => {
        // Act
        click('.cdx-dice-launcher');

        // Assert
        expect(element('.cdx-dice-tray')).not.toBeNull();
        expect(element('.cdx-dice-launcher')?.getAttribute('aria-expanded')).toBe('true');
        expect(text('.cdx-dice-empty')).toContain('Choose your dice and roll.');

        // Act
        click('.cdx-dice-close');

        // Assert
        expect(element('.cdx-dice-tray')).toBeNull();

        // Act
        click('.cdx-dice-launcher');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        fixture.detectChanges();

        // Assert
        expect(element('.cdx-dice-tray')).toBeNull();
    });

    it('should ignore Escape while the tray is closed', () => {
        // Act
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        fixture.detectChanges();

        // Assert
        expect(service.open()).toBe(false);
    });

    it('should select a die and update the roll label', () => {
        // Arrange
        click('.cdx-dice-launcher');

        // Act
        const d6 = elements<HTMLButtonElement>('.cdx-dice-choice').find(
            (button) => button.textContent?.trim() === 'd6'
        );
        d6?.click();
        fixture.detectChanges();

        // Assert
        expect(d6?.getAttribute('aria-pressed')).toBe('true');
        expect(text('.cdx-dice-roll-label')).toBe('Roll 1d6');
    });

    it('should adjust the dice count within bounds', () => {
        // Arrange
        click('.cdx-dice-launcher');
        const countButtons = elements<HTMLButtonElement>('.cdx-dice-step');

        // Assert
        expect(countButtons[0].disabled).toBe(true);

        // Act
        countButtons[1].click();
        fixture.detectChanges();

        // Assert
        expect(text('.cdx-dice-count-value')).toBe('2');
        expect(text('.cdx-dice-roll-label')).toBe('Roll 2d20');
        expect(countButtons[0].disabled).toBe(false);
    });

    it('should stop the count at the maximum', () => {
        // Arrange
        click('.cdx-dice-launcher');
        for (let index = 0; index < 25; index++) {
            elements<HTMLButtonElement>('.cdx-dice-step')[1].click();
            fixture.detectChanges();
        }

        // Assert
        expect(text('.cdx-dice-count-value')).toBe('20');
        expect(elements<HTMLButtonElement>('.cdx-dice-step')[1].disabled).toBe(true);
    });

    it('should clamp the modifier input', () => {
        // Arrange
        click('.cdx-dice-launcher');
        const input = element<HTMLInputElement>('.cdx-dice-modifier-input') as HTMLInputElement;

        // Act
        input.value = '250';
        input.dispatchEvent(new Event('change'));
        fixture.detectChanges();

        // Assert
        expect(input.value).toBe('100');

        // Act
        input.value = '-42';
        input.dispatchEvent(new Event('change'));
        fixture.detectChanges();

        // Assert
        expect(input.value).toBe('-42');

        // Act
        input.value = '';
        input.dispatchEvent(new Event('change'));
        fixture.detectChanges();

        // Assert
        expect(input.value).toBe('0');
    });

    it('should only offer advantage and disadvantage for a single d20', () => {
        // Arrange
        click('.cdx-dice-launcher');

        // Assert
        expect(element('.cdx-dice-mode')).not.toBeNull();

        // Act
        elements<HTMLButtonElement>('.cdx-dice-mode-button')[0].click();
        fixture.detectChanges();

        // Assert
        expect(elements<HTMLButtonElement>('.cdx-dice-mode-button')[0].getAttribute('aria-pressed')).toBe('true');

        // Act
        elements<HTMLButtonElement>('.cdx-dice-mode-button')[0].click();
        fixture.detectChanges();

        // Assert
        expect(elements<HTMLButtonElement>('.cdx-dice-mode-button')[0].getAttribute('aria-pressed')).toBe('false');

        // Act
        elements<HTMLButtonElement>('.cdx-dice-step')[1].click();
        fixture.detectChanges();

        // Assert
        expect(element('.cdx-dice-mode')).toBeNull();

        // Act
        elements<HTMLButtonElement>('.cdx-dice-step')[0].click();
        fixture.detectChanges();
        elements<HTMLButtonElement>('.cdx-dice-choice')
            .find((button) => button.textContent?.trim() === 'd6')
            ?.click();
        fixture.detectChanges();

        // Assert
        expect(element('.cdx-dice-mode')).toBeNull();
    });

    it('should roll the selected dice, show the result and add it to history', () => {
        // Arrange
        click('.cdx-dice-launcher');
        elements<HTMLButtonElement>('.cdx-dice-step')[1].click();
        fixture.detectChanges();

        // Act
        click('.cdx-dice-roll');

        // Assert
        expect(element('.cdx-dice-stage')?.classList.contains('cdx-dice-stage-rolling')).toBe(true);
        expect(text('.cdx-dice-formula')).toBe('2d20');
        expect(elements('.cdx-die')).toHaveLength(2);
        expect(Number(text('.cdx-dice-total'))).toBeGreaterThanOrEqual(2);
        expect(Number(text('.cdx-dice-total'))).toBeLessThanOrEqual(40);
        expect(elements('.cdx-dice-history-item')).toHaveLength(1);
    });

    it('should show critical and fumble badges from the rolled record', () => {
        // Arrange
        click('.cdx-dice-launcher');
        const originalRoll = service.roll.bind(service);
        const rollSpy = jest
            .spyOn(service, 'roll')
            .mockImplementationOnce((request) => originalRoll(request, () => 0.999))
            .mockImplementationOnce((request) => originalRoll(request, () => 0));

        // Act
        click('.cdx-dice-roll');

        // Assert
        expect(text('.cdx-dice-badge-critical')).toBe('Critical hit!');
        expect(element('.cdx-die-critical')).not.toBeNull();

        // Act
        click('.cdx-dice-roll');

        // Assert
        expect(text('.cdx-dice-badge-fumble')).toBe('Critical miss');
        expect(element('.cdx-die-fumble')).not.toBeNull();
        rollSpy.mockRestore();
    });

    it('should reroll from a history entry with its original settings', () => {
        // Arrange
        click('.cdx-dice-launcher');
        const d6 = elements<HTMLButtonElement>('.cdx-dice-choice').find(
            (button) => button.textContent?.trim() === 'd6'
        );
        d6?.click();
        elements<HTMLButtonElement>('.cdx-dice-step')[1].click();
        fixture.detectChanges();
        const input = element<HTMLInputElement>('.cdx-dice-modifier-input') as HTMLInputElement;
        input.value = '3';
        input.dispatchEvent(new Event('change'));
        fixture.detectChanges();
        click('.cdx-dice-roll');
        elements<HTMLButtonElement>('.cdx-dice-choice')
            .find((button) => button.textContent?.trim() === 'd20')
            ?.click();
        fixture.detectChanges();
        click('.cdx-dice-roll');

        // Act
        elements<HTMLButtonElement>('.cdx-dice-history-item')[1].click();
        fixture.detectChanges();

        // Assert
        expect(text('.cdx-dice-roll-label')).toBe('Roll 2d6');
        expect((element<HTMLInputElement>('.cdx-dice-modifier-input') as HTMLInputElement).value).toBe('3');
        expect(elements('.cdx-dice-history-item')).toHaveLength(3);
        expect(text('.cdx-dice-history-item .cdx-dice-history-label')).toBe('2d6 + 3');
    });

    it('should clear the history and return to the empty result state', () => {
        // Arrange
        click('.cdx-dice-launcher');
        click('.cdx-dice-roll');

        // Act
        click('.cdx-dice-clear');

        // Assert
        expect(element('.cdx-dice-history')).toBeNull();
        expect(element('.cdx-dice-empty')).not.toBeNull();
        expect(service.history()).toEqual([]);
    });

    it('should stop the rolling animation after a short delay', () => {
        // Arrange
        jest.useFakeTimers();
        click('.cdx-dice-launcher');
        click('.cdx-dice-roll');

        // Act
        jest.advanceTimersByTime(350);
        fixture.detectChanges();

        // Assert
        expect(element('.cdx-dice-stage')?.classList.contains('cdx-dice-stage-rolling')).toBe(false);
    });
});
