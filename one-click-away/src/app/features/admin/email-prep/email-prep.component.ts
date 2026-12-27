import { Component, inject, signal, computed, ViewChild, ElementRef, ChangeDetectorRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { EmailDraftService } from '../../../core/services/email-draft.service';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-email-prep',
  imports: [FormsModule],
  templateUrl: './email-prep.component.html',
  styleUrl: './email-prep.component.scss',
})
export class EmailPrepComponent {
  private emailDraftService = inject(EmailDraftService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  readonly draft = this.emailDraftService.draft;
  readonly docOpen = signal(false);
  readonly copied = signal(false);

  body = this.draft()?.emailBody ?? '';

  // חותמת למניעת מטמון — מתעדכנת בכל העתקה
  cacheBust = Date.now();

  @ViewChild('emailSource') private emailSource?: ElementRef<HTMLElement>;

  readonly docParagraphs = computed(() =>
    (this.draft()?.docBody ?? '').split('\n').filter((l) => l.trim())
  );

  get bodyParagraphs(): string[] {
    return this.body.split('\n').filter((l) => l.trim());
  }

  // כתובת תמונת הכרטיס שהשרת מייצר לפי שם הקובץ (+ חותמת נגד מטמון)
  get cardImageUrl(): string {
    const d = this.draft();
    if (!d) return '';
    return `${environment.apiUrl}/card?name=${encodeURIComponent(d.pdfFilename)}&v=${this.cacheBust}`;
  }

  constructor() {
    if (!this.draft()) {
      this.router.navigate(['/admin']);
    }
  }

  openDoc(): void { this.docOpen.set(true); }
  closeDoc(): void { this.docOpen.set(false); }

  async copyEmail(): Promise<void> {
    const d = this.draft();
    if (!d) return;

    // חותמת חדשה בכל העתקה → כתובת תמונה טרייה שלא נשלפת מהמטמון
    this.cacheBust = Date.now();
    this.cdr.detectChanges(); // לעדכן את ה-DOM לפני הקריאה

    const html = this.emailSource?.nativeElement.innerHTML ?? '';
    const plain = `${this.body}\n\n${d.link}`;

    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        }),
      ]);
    } catch {
      await navigator.clipboard.writeText(plain);
    }

    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
  }

  back(): void { this.router.navigate(['/admin']); }
}