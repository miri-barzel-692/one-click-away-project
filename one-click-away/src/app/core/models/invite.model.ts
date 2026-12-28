export interface Invite {
  id: string;
  recipientLabel: string;
  durationSeconds: number;
  createdAt: string;
  opened: boolean;
  // תוכן המסמך שה-AI יצר (אופציונלי — לקישורים ישנים/דמו ייתכן שחסר)
  pdfFilename?: string;
  orgName?: string;
  orgSubtitle?: string;
  docSubject?: string;
  docBody?: string;
  signName?: string;
  signRole?: string;
  logo?: string;
  accentColor?: string;
  // שדות ישנים (דמו)
  coordinatorName?: string;
  messageText?: string;
}

export interface CreatedInvite {
  id: string;
  recipientLabel: string;
  durationSeconds: number;
}

export interface NewInvite {
  recipientLabel: string;
  durationSeconds: number;
  pdfFilename: string;
  orgName: string;
  orgSubtitle: string;
  docSubject: string;
  docBody: string;
  signName: string;
  signRole: string;
  logo: string;
  accentColor: string;
}