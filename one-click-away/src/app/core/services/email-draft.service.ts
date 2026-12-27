import { Injectable, signal } from '@angular/core';

export interface EmailDraft {
  recipientLabel: string;
  durationSeconds: number;
  emailSubject: string;
  emailBody: string;
  pdfFilename: string;
  orgName: string;
  orgSubtitle: string;
  docSubject: string;
  docBody: string;
  signName: string;
  signRole: string;
  logo: string;
  accentColor: string;
  link: string;
}

@Injectable({ providedIn: 'root' })
export class EmailDraftService {
  readonly draft = signal<EmailDraft | null>(null);

  set(value: EmailDraft): void {
    this.draft.set(value);
  }
}