import { ToolCall } from './tool-call.model';

export interface InviteProposal {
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
  status: 'pending' | 'approved' | 'cancelled';
}

export interface ChatMessage {
  id: string;
  from: 'guide' | 'player';
  text: string;
  toolCalls: ToolCall[];
  createdAt: string;
  proposal?: InviteProposal;
}