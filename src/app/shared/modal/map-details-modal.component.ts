import { DialogRef, DIALOG_DATA } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

import { IMapDetailsModalData, IMapDetailsResult } from './i-modal';

@Component({
    selector: 'cdx-map-details-modal',
    standalone: true,
    imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatInputModule],
    templateUrl: './map-details-modal.component.html',
    styleUrl: './modal.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class MapDetailsModalComponent {
    protected readonly data = inject<IMapDetailsModalData>(DIALOG_DATA);
    protected readonly name = new FormControl<string>(this.data.name, {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(2), Validators.maxLength(80)]
    });
    protected readonly description = new FormControl<string>(this.data.description, {
        nonNullable: true,
        validators: [Validators.maxLength(280)]
    });

    private readonly dialogRef = inject<DialogRef<IMapDetailsResult | null>>(DialogRef);

    protected confirm(): void {
        if (this.name.invalid || this.description.invalid) {
            this.name.markAsTouched();
            this.description.markAsTouched();
            return;
        }

        this.dialogRef.close({ name: this.name.value.trim(), description: this.description.value.trim() });
    }

    protected cancel(): void {
        this.dialogRef.close(null);
    }
}
