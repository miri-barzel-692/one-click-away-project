import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AiGuideService } from '../../../core/services/ai-guide.service';
import { InvitesService } from '../../../core/services/invites.service';
import { EmailDraftService } from '../../../core/services/email-draft.service';
import { ChatMessage } from '../../../core/models/chat-message.model';

@Component({
  selector: 'app-guide-chat',
  imports: [FormsModule],
  templateUrl: './guide-chat.component.html',
  styleUrl: './guide-chat.component.scss',
})
export class GuideChatComponent {
  private agent = inject(AiGuideService);
  private invites = inject(InvitesService);
  private emailDraft = inject(EmailDraftService);
  private router = inject(Router);

  readonly open = signal(false);
  readonly messages = signal<ChatMessage[]>([]);
  readonly loading = signal(false);
  draft = '';

  toggle(): void {
    this.open.update((v) => !v);
  }

    send(): void {
    const text = this.draft.trim();
    if (!text || this.loading()) return;

    this.messages.update((list) => [...list, this.makeMessage('player', text)]);
    this.draft = '';
    this.loading.set(true);

    // הודעת העוזר מתחילה ריקה ומתמלאת תוך כדי הסטרימינג
    const guideMsg = this.makeMessage('guide', '');
    this.messages.update((list) => [...list, guideMsg]);

    this.agent.sendStream(
      text,
      (chunk) => {
        guideMsg.text += chunk;
        this.messages.update((list) => [...list]);
      },
      (actions) => {
        this.handleActions(actions);
        this.loading.set(false);
      },
    ).catch(() => {
      guideMsg.text = 'אירעה שגיאה. נסי שוב.';
      this.loading.set(false);
    });
  }

  private handleActions(actions: { type: string; payload: any }[]): void {
    for (const action of actions ?? []) {
      if (action.type === 'prepare_email') {
        const p = action.payload;
        const msg = this.makeMessage('guide', '');
        msg.proposal = {
          recipientLabel: p.recipient_label,
          durationSeconds: p.duration_seconds,
          emailSubject: p.email_subject,
          emailBody: p.email_body,
          pdfFilename: p.pdf_filename,
          orgName: p.org_name,
          orgSubtitle: p.org_subtitle,
          docSubject: p.doc_subject,
          docBody: p.doc_body,
          signName: p.sign_name,
          signRole: p.sign_role,
          logo: p.logo,
          accentColor: p.accent_color,
          status: 'pending',
        };
        this.messages.update((list) => [...list, msg]);
      }
    }
  }

  approve(msg: ChatMessage): void {
    if (!msg.proposal) return;
    const p = msg.proposal;
    this.invites.createInvite({
      recipientLabel: p.recipientLabel,
      durationSeconds: p.durationSeconds,
      pdfFilename: p.pdfFilename,
      orgName: p.orgName,
      orgSubtitle: p.orgSubtitle,
      docSubject: p.docSubject,
      docBody: p.docBody,
      signName: p.signName,
      signRole: p.signRole,
      logo: p.logo,
      accentColor: p.accentColor,
    }).subscribe({
      next: (invite) => {
        this.emailDraft.set({
          recipientLabel: p.recipientLabel,
          durationSeconds: p.durationSeconds,
          emailSubject: p.emailSubject,
          emailBody: p.emailBody,
          pdfFilename: p.pdfFilename,
          orgName: p.orgName,
          orgSubtitle: p.orgSubtitle,
          docSubject: p.docSubject,
          docBody: p.docBody,
          signName: p.signName,
          signRole: p.signRole,
          logo: p.logo,
          accentColor: p.accentColor,
          link: `${window.location.origin}/invite/${invite.id}`,
        });
        p.status = 'approved';
        this.messages.update((list) => [...list]);
        this.open.set(false);
        this.router.navigate(['/admin/email']);
      },
      error: () => {
        this.messages.update((list) => [...list, this.makeMessage('guide', 'יצירת ההזמנה נכשלה.')]);
      },
    });
  }

  cancel(msg: ChatMessage): void {
    if (!msg.proposal) return;
    msg.proposal.status = 'cancelled';
    this.messages.update((list) => [...list]);
  }

  private makeMessage(from: 'guide' | 'player', text: string): ChatMessage {
    return {
      id: crypto.randomUUID(),
      from,
      text,
      toolCalls: [],
      createdAt: new Date().toISOString(),
    };
  }
}